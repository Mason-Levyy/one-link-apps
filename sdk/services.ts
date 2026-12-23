/** The outside services this app offers, if any. */

import app from "#app";

import type { Service } from "./define";

export const SERVICES: Record<string, Service> = app.services ?? {};
export const SERVICE_IDS = Object.keys(SERVICES);

/** Keeps the ones that exist, in the order they are listed. */
export const knownServices = (picked: string[]) => SERVICE_IDS.filter((id) => picked.includes(id));

export const isGoogle = (id: string) => Boolean(SERVICES[id].googleScopes);

export const googleScopes = (picked: string[]) => [
  ...new Set(picked.flatMap((id) => SERVICES[id].googleScopes ?? [])),
];
