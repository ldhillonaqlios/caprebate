/**
 * THE CLAUDE CONNECTOR'S FRONT DOOR (Phase 166): a member of staff's own Claude reads what their role may read. It owns no
 * table: who may connect, and the keys, are the core's (src/core/connector-keys.ts), because they are a way of signing in.
 */
export { connectClaudeRoutes, connectReturn, connectorRoutes } from './routes.ts';
export { CONNECT_PATH } from './pages.ts';
