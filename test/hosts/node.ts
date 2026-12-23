import { sqliteStorage } from "../../hosts/node/sqlite";
import { onNode } from "./on-node";

export const { settings, VISITOR, send, personOf, stored } = await onNode(
  "x-visitor-address",
  sqliteStorage(":memory:"),
);
