import type { FastifyInstance, FastifyRequest } from 'fastify';
import { domainError } from '../core/errors.js';
import { shellPath } from './shell-path.js';

export type SecurityOptions = { host: string; origin: string; developmentOrigin?: string };

function exactOrigin(origin: string): string {
  const parsed = new URL(origin);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== origin)
    throw new Error('Invalid configured browser origin');
  return origin;
}

/**
 * A person following a link from another site to the app (QA F11): a top-level GET that the
 * router answers with the page shell, and nothing else. Only the router fallback (no matched
 * route) or the root serves the shell, so no API handler or file runs; the decoded path is
 * checked as well. The shell is the static index.html; its own API calls are same-origin.
 * Once the app is installed, its service worker forwards the navigation with fetch(); that
 * copy keeps Sec-Fetch-Mode «navigate» (no page script can set it) but arrives with
 * Sec-Fetch-Dest «empty», so both destinations count.
 */
const navigationDestinations = new Set(['document', 'empty']);

function pageNavigation(request: FastifyRequest): boolean {
  const route = request.routeOptions.url;
  return (
    request.method === 'GET' &&
    request.headers['sec-fetch-mode'] === 'navigate' &&
    navigationDestinations.has(String(request.headers['sec-fetch-dest'])) &&
    (route === undefined || route === '/') &&
    shellPath(request.url)
  );
}

function allowedSite(site: string | string[] | undefined, request: FastifyRequest): boolean {
  if (site === undefined || ['same-origin', 'same-site', 'none'].includes(String(site)))
    return true;
  return String(site) === 'cross-site' && pageNavigation(request);
}

function checkRequest(request: FastifyRequest, options: SecurityOptions): void {
  const reject = () => domainError('ORIGIN_REJECTED', 'Request origin is not allowed');
  if (request.headers.host !== options.host) throw reject();
  const site = request.headers['sec-fetch-site'];
  if (!allowedSite(site, request)) throw reject();
  if (!['POST', 'PATCH', 'PUT'].includes(request.method)) return;
  const origin = request.headers.origin;
  if (
    origin !== options.origin &&
    (options.developmentOrigin === undefined || origin !== options.developmentOrigin)
  )
    throw reject();
  const contentType = request.headers['content-type'];
  if (
    typeof contentType !== 'string' ||
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/iu.test(contentType)
  )
    throw reject();
  if (request.headers['x-ai-tasks-mutation'] !== '1') throw reject();
}

export function registerSecurity(app: FastifyInstance, options: SecurityOptions): void {
  exactOrigin(options.origin);
  if (options.developmentOrigin !== undefined) exactOrigin(options.developmentOrigin);
  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    );
    checkRequest(request, options);
  });
  app.addHook('onSend', async (_request, reply, payload) => {
    // Static delivery may set its own cache policy after onRequest.
    reply.header('Cache-Control', 'no-store');
    return payload;
  });
}
