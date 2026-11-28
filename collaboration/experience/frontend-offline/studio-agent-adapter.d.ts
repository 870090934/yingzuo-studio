export type StudioAdapterOperation = {
  id: string;
  mode: 'read' | 'suggest' | 'write';
  fields: string[];
  state: 'local' | 'host-required';
};

type RoleEntry = { id: string; rev: number; enabled: boolean };
type LocalStudioScope = { revision: number; roles: readonly RoleEntry[] };

export function readStudioAgentProjection(workflow: LocalStudioScope, roleId: string):
  | { ok: false; code: 'ROLE_UNKNOWN' }
  | {
      ok: true;
      scope: { revision: number; role: { id: string; revision: number; enabled: boolean } };
      operations: StudioAdapterOperation[];
      authority: 'none';
    };
