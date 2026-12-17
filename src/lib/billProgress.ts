/**
 * How far a bill (or regulation) has moved, for the status pill and the
 * progress track. Bills have no reliable structured status: `milestone` is
 * empty on migrated records and `statusText` is free text from StateNet
 * ("In Committee", "Passed Both Houses", "Approved: Chapter No. 9"), so this
 * reads the signals that do exist, strongest first: milestone, approval or
 * effective dates, the status text, then the recorded actions.
 */

export const BILL_STAGES = [
  'Introduced',
  'In committee',
  'Passed one chamber',
  'Passed both chambers',
  'Enacted',
] as const

export const REGULATION_STAGES = ['Proposed', 'Under review', 'Adopted'] as const

export type BillProgress = {
  kind: 'bill' | 'regulation'
  stages: readonly string[]
  /** Index of the furthest stage reached. */
  stage: number
  /** The bill failed, was vetoed or withdrawn after reaching `stage`. */
  stopped: boolean
  /** Short status for the pill. */
  label: string
}

export type BillProgressInput = {
  billType?: string | null
  milestone?: string | null
  statusText?: string | null
  approvalDate?: string | null
  effectiveDate?: string | null
  actions?: { action?: string | null }[] | null
}

const MILESTONES: Record<string, number> = {
  introduced: 0,
  'passed-one-chamber': 2,
  'passed-two-chambers': 3,
  approved: 4,
  enacted: 4,
}

const ENACTED =
  /^(approved|appproved|enacted|signed|public (act|law)|session law|chapter|law upheld)|signed by|line item veto/
const STOPPED =
  /fail|died|\bdead\b|veto|withdrawn|cancel|sine die|no further action|postponed indefinitely|passed by indefinitely/
const BOTH = /passed both|to governor|enrolled|passed to be enacted/
const COMMITTEE_PASS = /passed (first |sub)?committee|passed subcommittee/
const ONE = /^passed\b|passed (house|senate|assembly)|engrossed|^to (house|senate|assembly)\b/
const COMMITTEE =
  /comm?itt?e|reported from|held|hearing|heard|referred|pass recommend|deferred|substitut|amended|recommitted|calendar|general file|carried over|tabled|postponed|inactive/

function textStage(text: string): { stage: number; stopped?: boolean } | null {
  if (!text) return null
  if (ENACTED.test(text)) return { stage: 4 }
  if (STOPPED.test(text)) {
    if (/veto/.test(text)) return { stage: 3, stopped: true }
    if (/comm?itt?e/.test(text)) return { stage: 1, stopped: true }
    return { stage: 0, stopped: true }
  }
  if (BOTH.test(text)) return { stage: 3 }
  if (COMMITTEE_PASS.test(text)) return { stage: 1 }
  if (ONE.test(text)) return { stage: 2 }
  if (COMMITTEE.test(text)) return { stage: 1 }
  return { stage: 0 }
}

function actionStage(actions: BillProgressInput['actions']) {
  let stage = 0
  let passes = 0
  for (const entry of actions || []) {
    const text = (entry.action || '').trim().toLowerCase()
    if (!text) continue
    if (BOTH.test(text)) stage = Math.max(stage, 3)
    else if (/^passed\b/.test(text) && !COMMITTEE_PASS.test(text)) passes++
    else if (COMMITTEE.test(text)) stage = Math.max(stage, 1)
  }
  if (passes >= 2) stage = Math.max(stage, 3)
  else if (passes === 1) stage = Math.max(stage, 2)
  return stage
}

function regulationProgress(input: BillProgressInput, text: string): BillProgress {
  let stage = 0
  let stopped = false
  if (input.effectiveDate || input.approvalDate || /adopt|final rule|effective/.test(text)) stage = 2
  else if (/withdrawn|cancel/.test(text)) stopped = true
  else if (/final proposal|review|hearing/.test(text)) stage = 1
  const label = stopped ? 'Withdrawn' : REGULATION_STAGES[stage]
  return { kind: 'regulation', stages: REGULATION_STAGES, stage, stopped, label }
}

export function billProgress(input: BillProgressInput): BillProgress {
  const text = (input.statusText || '').trim().toLowerCase()
  const isRegulation =
    input.billType === 'Regulation' || /proposed rule|rule adoption|adopted rule/.test(text)
  if (isRegulation) return regulationProgress(input, text)

  let stage = 0
  let stopped = false
  const milestone = input.milestone ? MILESTONES[input.milestone] : undefined
  if (milestone !== undefined) stage = milestone
  if (input.approvalDate || input.effectiveDate) stage = 4
  if (stage < 4) {
    const fromText = textStage(text)
    if (fromText?.stopped) {
      stopped = true
      stage = Math.max(stage, fromText.stage, Math.min(actionStage(input.actions), 3))
    } else {
      stage = Math.max(stage, fromText?.stage ?? 0)
      if (stage < 4) stage = Math.max(stage, actionStage(input.actions))
    }
  }
  const label = stopped ? (/veto/.test(text) ? 'Vetoed' : 'Failed') : BILL_STAGES[stage]
  return { kind: 'bill', stages: BILL_STAGES, stage, stopped, label }
}

/**
 * StateNet action names lost their object in migration ("Introduced by",
 * "Referred to", with no sponsor or committee recorded). Show them as
 * complete phrases, adding the actor when it exists.
 */
const DANGLING: Record<string, string> = {
  'introduced by': 'Introduced',
  'referred to': 'Referred to committee',
  'held in': 'Held in committee',
  'heard in': 'Heard in committee',
  'hearing in': 'Committee hearing',
  'reported from': 'Reported from committee',
  'reported by': 'Reported from committee',
  'amended in': 'Amended in committee',
  'recommitted to': 'Recommitted to committee',
  'co-sponsored by': 'Co-sponsor added',
  'to governor -': 'Sent to governor',
  'to governor': 'Sent to governor',
  'public hearing scheduled -': 'Public hearing scheduled',
  'referred to calendar': 'Placed on calendar',
}

export function billActionLabel(action: string | null | undefined, actor?: string | null) {
  const raw = (action || '').trim()
  if (!raw) return ''
  const who = actor?.trim()
  if (who) return `${raw.replace(/\s*-\s*$/, '')} ${who}`
  const known = DANGLING[raw.toLowerCase()]
  if (known) return known
  const clean = raw.replace(/\s*-\s*$/, '')
  // ALL-CAPS actions ("PASSED", "APPROVED") read as shouting next to the rest.
  if (clean === clean.toUpperCase() && /[A-Z]/.test(clean)) {
    return clean.charAt(0) + clean.slice(1).toLowerCase()
  }
  return clean
}
