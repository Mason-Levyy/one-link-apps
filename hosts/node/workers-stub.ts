/** Stands in for "cloudflare:workers" outside Cloudflare. The OAuth library only asks
 * whether a handler extends this class, and ours doesn't. */
export class WorkerEntrypoint {}
