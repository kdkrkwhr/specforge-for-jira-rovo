/**
 * The rule vocabulary of SpecForge. All of it is deterministic data: the same
 * issue always produces the same findings, which is what makes the report
 * auditable and cheap enough to run on every issue view.
 */

export interface AmbiguityRule {
  id: string;
  /** Human-readable term that appears in evidence. */
  label: string;
  pattern: RegExp;
  advice: string;
  /** How much a hit inside an acceptance criterion should count. */
  weight: number;
}

export const ACCEPTANCE_CRITERIA_TITLES: RegExp[] = [
  /acceptance\s*criteri(a|on)/i,
  /definition\s*of\s*done/i,
  /done\s*criteri(a|on)/i,
  /수용\s*기준/,
  /인수\s*(?:기준|조건)/,
  /완료\s*(?:기준|조건)/,
  /검수\s*기준/,
  /요구\s*사항|요구사항/,
];

export const OUT_OF_SCOPE_TITLES: RegExp[] = [
  /out\s*of\s*scope/i,
  /non[-\s]?goals?/i,
  /not\s*in\s*scope/i,
  /범위\s*외/,
  /제외\s*(?:범위|사항)/,
  /비\s*목표/,
];

export const ACCEPTANCE_CRITERIA_FIELD_NAMES = [
  'acceptance criteria',
  'acceptance criterion',
  '수용 기준',
  '완료 기준',
];

const SUBJECTIVE_ADVICE = 'Name the value it has to reach: a number, a status code, or the screen state that proves it.';

export const AMBIGUITY_RULES: AmbiguityRule[] = [
  {
    id: 'fast',
    label: 'fast / quickly / 성능',
    pattern: /\b(?:fast|faster|quick|quickly|slow|speedy|performant|high[- ]performance)\b|빠르게|빠른\s*속도|신속(?:하게|히)/i,
    advice:
      'Replace with a measurable budget, for example "responds within 300 ms at p95" or "renders within 1 s on a mid-tier phone".',
    weight: 2,
  },
  {
    id: 'user-friendly',
    label: 'user-friendly / intuitive / easy',
    pattern: /\b(?:user[- ]friendly|intuitive|easy to use|simple to use|nice|pleasant|seamless|delightful)\b|사용하기\s*쉽|직관적|편리하게|간편하게|쉽게\s*사용/i,
    advice: 'Describe the exact step a user takes and the state they see afterwards instead of the feeling.',
    weight: 2,
  },
  {
    id: 'properly',
    label: 'properly / correctly / as expected',
    pattern: /\b(?:properly|correctly|as expected|appropriately|reasonably|sensibly|works? well)\b|제대로|정상적으로|적절(?:하게|히|한)|올바르게|알맞게/i,
    advice: 'State which behaviour is correct, so a reviewer can disagree with the requirement instead of the implementation.',
    weight: 2,
  },
  {
    id: 'etc',
    label: 'etc. / and so on / 기타 등등',
    pattern: /\b(?:etc\.?|and so on|and others|among others|misc\.?)\b|기타\s*등등|등등|그\s*외\s*여러/i,
    advice: 'Enumerate every case that is in scope. A trailing "etc." is a hidden decision for the implementer.',
    weight: 1,
  },
  {
    id: 'some',
    label: 'some / several / various / 여러',
    pattern: /\b(?:some|several|various|a few|many|multiple)\b|여러|일부|몇\s*몇|다양한/i,
    advice: 'Give the count or the condition that decides the set.',
    weight: 1,
  },
  {
    id: 'improve',
    label: 'improve / enhance / better / 개선',
    pattern: /\b(?:improve|improved?|enhance|better|optimise|optimize|modernise|modernize)\b|개선|향상|고도화|더\s*나은/i,
    advice: 'Translate the improvement into the metric that moves and by how much.',
    weight: 2,
  },
  {
    id: 'robust',
    label: 'robust / stable / 안정적',
    pattern: /\b(?:robust|stable|reliable|resilient|scalable|flexible)\b|안정적|견고|확장\s*가능|유연하게/i,
    advice: 'Name the failure it survives and the load it scales to.',
    weight: 1,
  },
  {
    id: 'conditional',
    label: 'as needed / if possible / 가능하면',
    pattern: /\b(?:as needed|if necessary|if possible|where possible|as appropriate|as required|when needed)\b|필요에?\s*따라|필요시|가능하면|상황에\s*따라|필요한\s*경우/i,
    advice: 'Decide now whether it is in scope. "If necessary" moves the decision to whoever implements it.',
    weight: 2,
  },
  {
    id: 'deferred',
    label: 'TBD / later / 추후',
    pattern: /\b(?:TBD|TBC|to be decided|to be determined|later|for now|temporarily)\b|추후|나중에|일단|임시로/i,
    advice: 'Resolve it or record it as an explicit open question with an owner.',
    weight: 3,
  },
  {
    id: 'vague-todo',
    label: 'TODO / FIXME / ???',
    pattern: /\b(?:TODO|FIXME|XXX)\b|\?\?\?|ㅇㅇ|미정/,
    advice: 'An unresolved marker left in the description will be copied into the implementation.',
    weight: 3,
  },
  {
    id: 'graceful',
    label: 'handle / graceful / 예외 처리',
    pattern: /\b(?:handle gracefully|gracefully|deal with|take care of)\b|적절히\s*처리|잘\s*처리|알아서\s*처리|대충/i,
    advice: 'Say what the user sees and what the system writes when it fails.',
    weight: 2,
  },
];

const MEASURABLE_PATTERNS: RegExp[] = [
  /\b\d+(?:[.,]\d+)?\s*(?:ms|milliseconds?|s|secs?|seconds?|mins?|minutes?|hours?|days?|%|kb|mb|gb|tb|rps|qps|px|rows?|records?|items?|users?|requests?)\b/i,
  /(?:<=|>=|<|>|≤|≥)\s*\d/,
  /\b(?:4\d{2}|5\d{2})\b/,
  /\b(?:at most|at least|no more than|no less than|not more than|within|exactly|only when|not before|no later than)\b/i,
  /\b(?:returns?|responds?|displays?|shows?|renders?|creates?|writes?|sends?|rejects?|throws?|redirects?|logs?|emits?|persists?|deletes?|updates?|notifies?|opens?|closes?|blocks?|prevents?|allows?|stores?|publishes?)\b/i,
  /(?:표시(?:된다|되어야|한다)|반환(?:한다|되어야)|저장(?:된다|되어야)|생성(?:된다|되어야)|차단(?:된다|되어야)|허용(?:된다|되어야)|실패(?:한다|해야)|성공(?:한다|해야)|노출(?:된다|되어야)|남긴다|보낸다|비활성화(?:된다|되어야))/,
  /^\s*(?:given|when|then)\b/i,
];

const EDGE_CASE_PATTERN =
  /\b(?:errors?|fail(?:s|ed|ure)?|invalid|empty|null|missing|timeout|timed out|retry|rate[- ]limit|429|40[0134]|50\d|unauthori[sz]ed|forbidden|duplicate|duplication|concurrent|race condition|offline|cancel(?:led|ed)?|rollback|boundary|max(?:imum)?|min(?:imum)?|zero|negative|malformed|expired|permissions?|disabled|archiv(?:ed|e)|deleted|not found|conflict|partial|overflow|legacy|edge case|corrupt)\b|실패|오류|에러|예외|빈\s*값|없는\s*경우|시간\s*초과|타임아웃|재시도|중복|동시|권한\s*없|취소|롤백|최대|최소|0\s*건|음수|만료|비활성|삭제된|찾을\s*수\s*없|충돌|부분\s*실패/i;

const TEST_TERMS =
  /\b(?:test|tests|tested|testing|assert|assertion|spec|unit test|integration test|e2e|end[- ]to[- ]end|qa|verify|verification|checklist|regression)\b|테스트|검증|확인\s*방법|회귀/i;

export interface TopicRule {
  id: string;
  label: string;
  pattern: RegExp;
  /** Keyword groups used to decide whether the issue already covers the topic. */
  coveredBy: RegExp;
  question: string;
}

export const CONTEXT_TOPICS: TopicRule[] = [
  {
    id: 'security',
    label: 'authentication / authorisation',
    pattern: /authentication|authori[sz]ation|permission|access control|token|oauth|scope|csrf|xss|인증|인가|권한/i,
    coveredBy: /authentication|authori[sz]ation|permission|token|oauth|scope|인증|인가|권한/i,
    question: 'Who is allowed to do this, and what happens to everyone else?',
  },
  {
    id: 'rate-limit',
    label: 'rate limiting',
    pattern: /rate[- ]?limit|throttl|quota|429|요청\s*제한|호출\s*제한/i,
    coveredBy: /rate[- ]?limit|throttl|quota|429|요청\s*제한|호출\s*제한/i,
    question: 'What is the limit, and what does a caller see when they hit it?',
  },
  {
    id: 'performance',
    label: 'performance budget',
    pattern: /performance|latency|p9\d|throughput|response time|sla|load\s*test|성능|지연|응답\s*시간/i,
    coveredBy: /performance|latency|p9\d|throughput|response time|sla|성능|지연|응답\s*시간|ms\b/i,
    question: 'What is the latency or throughput budget this has to meet?',
  },
  {
    id: 'accessibility',
    label: 'accessibility',
    pattern: /accessib|a11y|screen reader|wcag|aria|keyboard navigation|접근성|스크린\s*리더/i,
    coveredBy: /accessib|a11y|screen reader|wcag|aria|keyboard|접근성/i,
    question: 'Does the acceptance criteria cover keyboard and screen-reader use?',
  },
  {
    id: 'i18n',
    label: 'localisation',
    pattern: /i18n|l10n|locali[sz]ation|translation|locale|time ?zone|다국어|번역|현지화|시간대/i,
    coveredBy: /i18n|l10n|locali[sz]ation|translation|locale|time ?zone|다국어|번역|현지화|시간대/i,
    question: 'Which locales and time zones are in scope?',
  },
  {
    id: 'observability',
    label: 'observability',
    pattern: /observab|monitoring|metrics?|traces?|alerts?|dashboards?|logging|모니터링|지표|알림|로그/i,
    coveredBy: /observab|monitoring|metrics?|traces?|alerts?|logging|모니터링|지표|알림|로그/i,
    question: 'How will the team know this is working or failing in production?',
  },
  {
    id: 'migration',
    label: 'migration / rollback',
    pattern: /migration|backfill|rollback|deprecat|migrate|마이그레이션|이관|롤백|백필/i,
    coveredBy: /migration|backfill|rollback|deprecat|마이그레이션|이관|롤백/i,
    question: 'How is existing data migrated and how is the change rolled back?',
  },
  {
    id: 'data-retention',
    label: 'data retention',
    pattern: /retention|gdpr|pii|personal data|right to be forgotten|보존|개인정보/i,
    coveredBy: /retention|gdpr|pii|personal data|보존|개인정보|삭제\s*정책/i,
    question: 'How long is the data kept, and how is it deleted?',
  },
  {
    id: 'concurrency',
    label: 'concurrency / idempotency',
    pattern: /concurren|race condition|idempoten|duplicate|동시성|중복\s*요청/i,
    coveredBy: /concurren|race condition|idempoten|duplicate|동시|중복/i,
    question: 'What happens when the same operation runs twice or at the same time?',
  },
];

export interface AmbiguityHit {
  ruleId: string;
  label: string;
  term: string;
  index: number;
  sentence: string;
  advice: string;
  weight: number;
  inAcceptanceCriteria: boolean;
}

export function findAmbiguities(text: string, acceptanceText = ''): AmbiguityHit[] {
  const hits: AmbiguityHit[] = [];
  for (const rule of AMBIGUITY_RULES) {
    const flags = rule.pattern.flags.includes('g') ? rule.pattern.flags : `${rule.pattern.flags}g`;
    const pattern = new RegExp(rule.pattern.source, flags);
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const index = match.index;
      hits.push({
        ruleId: rule.id,
        label: rule.label,
        term: match[0],
        index,
        sentence: sentenceAt(text, index),
        advice: rule.advice,
        weight: rule.weight,
        inAcceptanceCriteria: acceptanceText.includes(match[0]),
      });
      if (match[0].length === 0) pattern.lastIndex += 1;
    }
  }
  return hits.sort((a, b) => a.index - b.index);
}

function sentenceAt(text: string, offset: number): string {
  const before = Math.max(text.lastIndexOf('\n', offset), text.lastIndexOf('. ', offset));
  const afterCandidates = [text.indexOf('\n', offset), text.indexOf('. ', offset)];
  const after = Math.min(...afterCandidates.filter((value) => value >= 0));
  const start = before < 0 ? 0 : before + 1;
  const end = Number.isFinite(after) ? after + 1 : text.length;
  return text.slice(start, end).replace(/\s+/g, ' ').trim();
}

export function isMeasurable(text: string): boolean {
  return MEASURABLE_PATTERNS.some((pattern) => pattern.test(text));
}

export function coversEdgeCase(text: string): boolean {
  return EDGE_CASE_PATTERN.test(text);
}

export function mentionsTestApproach(text: string): boolean {
  return TEST_TERMS.test(text);
}

export function topicsIn(text: string): TopicRule[] {
  return CONTEXT_TOPICS.filter((topic) => topic.pattern.test(text));
}

export function isCovered(topic: TopicRule, text: string): boolean {
  return topic.coveredBy.test(text);
}

export type IssueBucket = 'bug' | 'ui' | 'api' | 'data' | 'generic';

export function bucketFor(issueType: string, summary: string, body: string): IssueBucket {
  const haystack = `${issueType} ${summary} ${body}`;
  if (/bug|defect|incident|regression|버그|오류|장애/i.test(issueType) || /^(?:fix|bug)\b/i.test(summary)) return 'bug';
  if (/\b(?:api|endpoint|server|backend|service|webhook|integration)\b|엔드포인트|서버|백엔드/i.test(haystack)) return 'api';
  if (/\b(?:ui|screen|page|panel|button|form|dialog|modal|view|layout|css)\b|화면|버튼|페이지|패널|폼/i.test(haystack)) return 'ui';
  if (/\b(?:migration|batch|job|import|export|etl|pipeline|backfill)\b|마이그레이션|배치|이관/i.test(haystack)) return 'data';
  return 'generic';
}

interface GeneratedCriterionTemplate {
  topic: string;
  keywords: RegExp;
  text: string;
}

export const GENERATED_CRITERIA: Record<IssueBucket, GeneratedCriterionTemplate[]> = {
  bug: [
    {
      topic: 'reproduction',
      keywords: /reproduc|steps to reproduce|재현/i,
      text: 'Given the original reproduction steps When the fix is applied Then the reported symptom no longer occurs',
    },
    {
      topic: 'regression-test',
      keywords: /regression|회귀/i,
      text: 'Given the same state as the report When the fix is applied Then a regression test fails before the fix and passes after it',
    },
    {
      topic: 'related-path',
      keywords: /related|같은\s*원인|동일\s*원인/i,
      text: 'Given the root cause also affects the related path Then that path is covered by this fix or by a linked follow-up',
    },
  ],
  ui: [
    {
      topic: 'error-state',
      keywords: /error|failure|오류|실패|에러/i,
      text: 'Given the data cannot be loaded When the screen opens Then an error state with a retry action is shown and no partially rendered data is left behind',
    },
    {
      topic: 'empty-state',
      keywords: /empty|no results|빈|결과\s*없/i,
      text: 'Given there are no results When the screen opens Then an empty state explains what the user can do next',
    },
    {
      topic: 'permission-state',
      keywords: /permission|disabled|권한|비활성/i,
      text: 'Given the user lacks permission for the action When they attempt it Then the action is disabled and the reason is visible',
    },
    {
      topic: 'accessibility',
      keywords: /accessib|keyboard|aria|접근성|키보드/i,
      text: 'Given the screen is used with a keyboard and a screen reader Then every control is reachable, labelled and in a logical focus order',
    },
  ],
  api: [
    {
      topic: 'validation',
      keywords: /invalid|validation|400|검증|유효/i,
      text: 'Given a request with a missing or malformed required field When the endpoint is called Then it returns 400 with a field-level error and writes nothing',
    },
    {
      topic: 'authorization',
      keywords: /permission|403|unauthori[sz]ed|권한|인증/i,
      text: 'Given a caller without the required permission When the endpoint is called Then it returns 403 and the body does not leak the resource',
    },
    {
      topic: 'idempotency',
      keywords: /idempoten|duplicate|중복/i,
      text: 'Given the same request is sent twice with the same idempotency key Then exactly one record is created',
    },
    {
      topic: 'dependency-failure',
      keywords: /dependency|timeout|503|의존|장애/i,
      text: 'Given the downstream dependency is unavailable When the endpoint is called Then it returns 503 within 2 seconds and logs the dependency error',
    },
  ],
  data: [
    {
      topic: 'empty-input',
      keywords: /empty|zero|빈|0\s*건/i,
      text: 'Given an empty input When the job runs Then it completes successfully and writes no partial records',
    },
    {
      topic: 'rerun',
      keywords: /rerun|idempoten|재실행|중복/i,
      text: 'Given a record fails mid-batch When the job runs again Then the second run does not duplicate rows that already succeeded',
    },
    {
      topic: 'oversized-value',
      keywords: /max|truncat|최대|초과/i,
      text: 'Given a value above the maximum allowed size Then the run stops with a named error instead of truncating silently',
    },
  ],
  generic: [
    {
      topic: 'invalid-input',
      keywords: /invalid|empty|실패|검증/i,
      text: 'Given an invalid or empty input When the workflow runs Then it fails with a named error and leaves no partial side effect',
    },
    {
      topic: 'permission',
      keywords: /permission|권한/i,
      text: 'Given the user lacks permission When they attempt the action Then it is rejected with a message that names the missing permission',
    },
    {
      topic: 'repeat',
      keywords: /idempoten|duplicate|again|중복|재실행/i,
      text: 'Given the operation runs twice Then the second run has no additional effect',
    },
    {
      topic: 'dependency-failure',
      keywords: /downstream|dependency|timeout|의존/i,
      text: 'Given a downstream dependency fails Then the failure is surfaced to the user and recorded, not swallowed',
    },
  ],
};
