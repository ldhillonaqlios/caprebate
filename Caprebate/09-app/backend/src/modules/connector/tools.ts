/**
 * WHAT CLAUDE CAN LOOK UP. Phase 166 opens the door with one tool, which says whose Claude this is and what it may see;
 * the lookups themselves are the next phase's.
 */
import type { Tool } from './mcp.ts';

export const TOOLS: readonly Tool[] = Object.freeze([
  {
    name: 'who_am_i', title: 'Who am I connected as',
    description: 'Says which Cap Rebate login this Claude is connected as, and its role. Use it to check the connection works.',
    input: { type: 'object', properties: {}, additionalProperties: false },
    run: (c) => JSON.stringify({ connected_as: c.display_name, role: c.actor.role, access: 'read only' }),
  },
] satisfies Tool[]);
