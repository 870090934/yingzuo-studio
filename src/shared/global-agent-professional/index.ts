import rolePackage from './role-package.json' with {type:'json'};
import facets from './facets.json' with {type:'json'};
import reviewNotes from './review-notes.json' with {type:'json'};

/** Fixed references identify the professional evidence. They do not register tools or grant access. */
export const professionalSources = rolePackage.roles[0].knowledge.sources;

const directorInstructions = rolePackage.roles[0].systemPrompt;

export interface ProfessionalPromptSelection {
  /** #92 domain names; these select written guidance, never current user data. */
  facets?: readonly string[];
  /** Individual N4 evidence IDs, supplied only when an optional review is requested. */
  reviewCaseIds?: readonly string[];
}

/** Builds the instruction message from local editorial content only. Never interpolate user or tool text here. */
export function buildProfessionalSystemPrompt(selection: ProfessionalPromptSelection = {}): string {
  const domains = new Set(selection.facets);
  const cases = new Set(selection.reviewCaseIds);
  const instructions = [directorInstructions];
  for (const facet of facets) {
    if (domains.has(facet.domain)) {
      instructions.push(`${facet.domain}（${facet.anchor}）。先核对${facet.scope}。${facet.guidance}`);
    }
  }
  const selectedNotes = reviewNotes.filter(note => cases.has(note.id));
  if (selectedNotes.length) {
    instructions.push('以下为指定历史审核案例的判断。案例事实不得代入本次人物；类别仅用于解释，不能触发动作。');
    for (const note of selectedNotes) instructions.push(`${note.id}（${note.category}）：${note.advice}`);
  }
  return instructions.join('\n\n');
}
