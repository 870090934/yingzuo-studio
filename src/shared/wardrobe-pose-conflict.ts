import type {Snapshot} from './types';
import {POSE_LIBRARY_ID, referencePoseLocked} from './pose-expression';
import {WARDROBE_ID} from './wardrobe';

type Hand = '左' | '右';
type PoseSource = 'pose_expression' | 'storyboard';

export interface WardrobePoseConflict {
  ruleId: 'PF10';
  severity: 'CONFIRM';
  hand: Hand;
  prop: string;
  poseSource: PoseSource;
  shotId?: string;
}

// Only standalone positive directions establish concurrent actions. Alternatives,
// sequences, screen-relative sides and prose from other owners remain unclassified.
const grip = /^(?:确认)?(?:本角色|主体|人物)?(左|右)手(?:正|正在)?(?:手持|持握|握持|拿着|握着|拿|持|握)(?:着)?(?:同一把|一把|一只|同一只|这把|该)?(折叠扇|折扇|纸扇|扇|小型翻盖包|翻盖包|金属数据盒|数据盒)$/u;
const pocket = /^(?:(双手|两手|左手|右手))?(?:均|都|各自)?(?:插兜|插袋|揣兜|(?:插|伸|揣|放)(?:进|入|到|在)?(?:两侧)?(?:裤兜|衣兜|兜|裤袋|口袋)(?:里|内|中)?)$/u;

function standalone(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/[。.!！]$/u, '').trim() : '';
}

function handInPocket(value: unknown, hand: Hand, implicitHand = false): boolean {
  const match = pocket.exec(standalone(value));
  return !!match && (match[1] === hand + '手' || match[1] === '双手' || match[1] === '两手' || (!match[1] && implicitHand));
}

/** Read-only PF10 evidence for already adopted inputs of one new still shot. */
export function wardrobePoseConflict(snapshot: Snapshot): WardrobePoseConflict | undefined {
  if (snapshot.operation === 'edit' || snapshot.preparation || snapshot.additionalIdentities?.length) return;
  const blocks = snapshot.inputs?.parameters ?? [];
  const wardrobe = blocks.find(block => block.id === WARDROBE_ID)?.wardrobe;
  if (!wardrobe) return;
  const {custom_values, selections, supplement} = wardrobe.choice;
  const directProp = standalone(custom_values.wa_prop);
  if (!directProp && selections.wa_prop?.includes('WA_PROP_NONE')) return;
  const held = grip.exec(directProp || standalone(supplement));
  if (!held) return;
  const hand = held[1] as Hand;
  const prop = held[2] === '扇' ? '折扇' : held[2];

  const pose = blocks.find(block => block.id === POSE_LIBRARY_ID);
  const shot = snapshot.storyboard?.shot;
  if (pose) {
    const choice = pose.lookChoice;
    const handField = hand === '左' ? 'left_hand' : 'right_hand';
    const pocketChosen = choice
      ? handInPocket(choice.custom_values[handField], hand, true) ||
        handInPocket(choice.custom_values.hands_relation, hand) || handInPocket(choice.supplement, hand)
      : handInPocket(pose.text, hand);
    if (!pocketChosen) return;
  } else {
    if (referencePoseLocked(snapshot.preserveFrom) || snapshot.inputs?.white || snapshot.inputs?.sketch ||
        !handInPocket(shot?.performance, hand)) return;
  }
  return {ruleId: 'PF10', severity: 'CONFIRM', hand, prop, poseSource: pose ? POSE_LIBRARY_ID : 'storyboard',
    ...(shot ? {shotId: shot.id} : {})};
}

export function assertWardrobePoseCompatibility(snapshot: Snapshot): void {
  const issue = wardrobePoseConflict(snapshot);
  if (!issue) return;
  const pose = issue.poseSource === 'storyboard' ? '分镜的本镜表演' : '姿态与表演';
  throw Error('人物' + issue.hand + '手已确认持' + issue.prop + '，同一镜还要求这只手插兜。请在「' + pose
    + '」调整手势，或在「服装与配饰」明确同一件道具的放置方式，再重新生成。');
}
