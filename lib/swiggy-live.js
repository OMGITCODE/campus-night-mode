// Connects to Swiggy's Food MCP server with the signed-in user's account.
//
// The prototype only ever READS from Swiggy: it searches restaurants, reads
// menus and tracks orders the student placed in the Swiggy app. Cart, coupon,
// payment and order tools are deliberately not allowed, so nothing here can
// place an order or spend money.

import { randomBytes } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';

export const READ_ONLY_TOOLS = new Set([
  'get_addresses',
  'search_restaurants',
  'get_restaurant_menu',
  'track_food_order',
  'get_food_delivery_status',
]);

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// Keeps the OAuth client registration, tokens and PKCE verifier in memory
// only. Restarting the server signs you out, and no Swiggy token is ever
// written to disk.
class MemoryOAuthProvider {
  constructor(redirectUrl) {
    this._redirectUrl = redirectUrl;
    this._clientInformation = undefined;
    this._tokens = undefined;
    this._codeVerifier = undefined;
    this.expectedState = undefined;
    this.authorizationUrl = undefined;
  }

  get redirectUrl() {
    return this._redirectUrl;
  }

  get clientMetadata() {
    return {
      client_name: 'Campus Night Mode (student prototype)',
      redirect_uris: [this._redirectUrl],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  }

  // Random value checked on the way back from Swiggy's sign-in page.
  state() {
    this.expectedState = randomBytes(16).toString('hex');
    return this.expectedState;
  }

  clientInformation() {
    return this._clientInformation;
  }

  saveClientInformation(info) {
    this._clientInformation = info;
  }

  tokens() {
    return this._tokens;
  }

  saveTokens(tokens) {
    this._tokens = tokens;
  }

  redirectToAuthorization(url) {
    // A server can't open the browser itself: the app opens this URL instead.
    this.authorizationUrl = url.toString();
  }

  saveCodeVerifier(verifier) {
    this._codeVerifier = verifier;
  }

  codeVerifier() {
    if (!this._codeVerifier) throw new Error('No Swiggy sign-in is in progress.');
    return this._codeVerifier;
  }

  invalidateCredentials(scope) {
    if (scope === 'all' || scope === 'client') this._clientInformation = undefined;
    if (scope === 'all' || scope === 'tokens') this._tokens = undefined;
    if (scope === 'all' || scope === 'verifier') this._codeVerifier = undefined;
  }
}

function textOf(result) {
  return (result?.content ?? [])
    .filter((c) => c.type === 'text')
    .map((c) => c.text)
    .join('\n');
}

// Swiggy puts the payload in structuredContent, usually wrapped in { data }.
function payloadOf(result) {
  let body = result.structuredContent;
  if (body == null) {
    const text = textOf(result);
    try {
      body = JSON.parse(text);
    } catch {
      body = { text };
    }
  }
  return body && typeof body === 'object' && 'data' in body ? body.data : body;
}

export class SwiggyLive {
  constructor({ serverUrl, redirectUrl }) {
    this.serverUrl = new URL(serverUrl);
    this.provider = new MemoryOAuthProvider(redirectUrl);
    this.client = null;
    this.pendingTransport = null;
    this.lastError = null;
  }

  status() {
    const base = { server: this.serverUrl.href };
    if (this.client) return { ...base, state: 'connected' };
    if (this.pendingTransport) {
      return { ...base, state: 'awaiting_sign_in', authUrl: this.provider.authorizationUrl };
    }
    return { ...base, state: 'disconnected', lastError: this.lastError };
  }

  /** Connects with saved tokens, or prepares the Swiggy sign-in URL for the user to open. */
  async connect() {
    if (this.client) return this.status();
    this.provider.authorizationUrl = undefined;
    const transport = new StreamableHTTPClientTransport(this.serverUrl, { authProvider: this.provider });
    const client = new Client({ name: 'campus-night-mode-prototype', version: '0.1.0' });
    try {
      await client.connect(transport);
      this.client = client;
      this.pendingTransport = null;
      this.lastError = null;
    } catch (err) {
      if (err instanceof UnauthorizedError && this.provider.authorizationUrl) {
        this.pendingTransport = transport;
      } else {
        this.lastError = err.message;
        await transport.close().catch(() => {});
        throw httpError(502, `Couldn't reach Swiggy: ${err.message}`);
      }
    }
    return this.status();
  }

  /** Handles the redirect back from Swiggy's sign-in page. */
  async finishSignIn({ code, state, error }) {
    if (error) throw httpError(400, `Swiggy sign-in was not completed (${error}).`);
    if (!this.pendingTransport) throw httpError(400, 'No Swiggy sign-in is in progress. Start again from the app.');
    if (!state || state !== this.provider.expectedState) {
      throw httpError(400, "The sign-in check didn't match. Start again from the app.");
    }
    if (!code) throw httpError(400, 'Swiggy did not send a sign-in code.');

    const transport = this.pendingTransport;
    this.pendingTransport = null;
    this.provider.expectedState = undefined;
    await transport.finishAuth(code);
    await transport.close().catch(() => {});

    const status = await this.connect();
    if (status.state !== 'connected') throw httpError(502, 'Signed in, but Swiggy still asked for authorization.');
  }

  async disconnect() {
    const client = this.client;
    this.client = null;
    this.pendingTransport = null;
    this.provider.invalidateCredentials('all');
    await client?.close().catch(() => {});
  }

  /** Calls one of the read-only Swiggy tools and returns its data payload. */
  async call(name, args = {}) {
    if (!READ_ONLY_TOOLS.has(name)) throw httpError(403, `This prototype doesn't call ${name}.`);
    if (!this.client) throw httpError(409, 'Not connected to Swiggy. Connect from the app first.');

    let result;
    try {
      result = await this.client.callTool({ name, arguments: args });
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        await this.disconnect();
        throw httpError(401, 'Your Swiggy session ended. Connect again.');
      }
      throw httpError(502, `Swiggy request failed: ${err.message}`);
    }
    if (result.isError) {
      throw httpError(502, textOf(result).slice(0, 300) || `Swiggy returned an error for ${name}.`);
    }
    return payloadOf(result);
  }
}
