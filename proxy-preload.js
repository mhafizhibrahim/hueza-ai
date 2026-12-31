// HuezaAI dev: komputer Muse hanya bisa keluar internet lewat proxy.
// Library `ws` (gateway Discord) dan axios tidak membaca env proxy,
// jadi preload ini memasang proxy agent ke request http/https.
// Fetch bawaan Node ditangani NODE_USE_ENV_PROXY=1 di unit systemd.
const http = require('http');
const https = require('https');
const { HttpsProxyAgent } = require('https-proxy-agent');

const proxyUrl = process.env.https_proxy || process.env.HTTPS_PROXY;
if (proxyUrl) {
  const agent = new HttpsProxyAgent(proxyUrl);
  for (const mod of [http, https]) {
    const original = mod.request;
    mod.request = function (...args) {
      const opts = args.find((a) => a && typeof a === 'object' && !(a instanceof URL));
      const urlArg = args.find((a) => a instanceof URL || typeof a === 'string');
      const host = (opts && (opts.hostname || opts.host)) || (urlArg ? new URL(urlArg).hostname : '');
      const lokal = ['localhost', '127.0.0.1', '::1'].includes(String(host).replace(/:\d+$/, '').replace(/^\[|\]$/g, ''));
      if (opts && !opts.agent && !lokal) opts.agent = agent;
      return original.apply(this, args);
    };
  }
}
