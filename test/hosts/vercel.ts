import { redisStorage } from "../../hosts/vercel/redis";
import { fakeRedis } from "./fake-redis";
import { onNode } from "./on-node";

export const { settings, VISITOR, send, personOf, stored } = await onNode(
  "x-real-ip",
  redisStorage(fakeRedis()),
);
