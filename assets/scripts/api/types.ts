export type IssueType = 'loop' | 'chain' | 'conflict' | 'noop' | 'duplicate' | 'redundant' | 'shadow' | 'broken';
export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type ScanStatus = 'running' | 'done' | 'partial' | 'failed';

export type TypeCounts = Partial<Record<IssueType, number>>;

export interface SourceStats {
	label: string;
	available: boolean;
	rules: number;
	skipped: number;
	issues?: number;
}

export interface Scan {
	id: number;
	status: ScanStatus;
	trigger: 'manual' | 'cli' | 'cron' | 'ability' | 'activation';
	user: string;
	started_at: string;
	finished_at: string | null;
	duration_ms: number;
	rule_count: number;
	issue_count: number;
	score: number;
	totals: {
		types?: TypeCounts;
		severities?: Partial<Record<Severity, number>>;
		sources?: Record<string, SourceStats>;
	};
	message: string;
}

export interface TrendPoint {
	id: number;
	finished_at: string | null;
	score: number;
	issue_count: number;
	types: TypeCounts;
	severities: Partial<Record<Severity, number>>;
}

export interface SourceSummary {
	slug: string;
	label: string;
	available: boolean;
	rules: number;
}

export interface Schedule {
	enabled: boolean;
	frequency: 'daily' | 'weekly' | 'monthly';
	/** Day of the month 1–28, or 0 for the last day (monthly). */
	month_day: number;
	/** 0 = Sunday … 6 = Saturday. */
	days: number[];
	/** 0–23, site time. */
	hours: number[];
}

export interface Settings {
	retention_mode: 'days' | 'count';
	retention_count: number;
	retention_days: number;
	schedule: Schedule;
	/** Whether the walkthrough is offered on this site. */
	walkthrough: boolean;
}

export interface Retention {
	text: string;
	next_cleanup: string | null;
}

export interface Summary {
	latest: Scan | null;
	/** The scan queued on activation has not run yet; the dashboard starts it. */
	first_scan?: boolean;
	trend: TrendPoint[];
	sources: SourceSummary[];
	running: boolean;
	settings: Settings;
	retention: Retention;
	next_scan: string | null;
	leftovers: Leftover[];
	targets: { slug: string; label: string }[];
	/** A log deletion an AI client asked for, waiting for approval. */
	flush_request: FlushRequest | null;
}

export interface FlushRequest {
	id: string;
	scope: 'history' | 'changes' | 'all';
	scans: number;
	changes: number;
	by: string;
	created: string;
	expires: string;
}

export interface Leftover {
	slug: string;
	label: string;
	rules: number;
	/** Number of own tables (Redirection, Rank Math); 0 for option/post storage. */
	tables: number;
}

export interface LeftoverRule {
	id: string;
	from: string;
	to: string;
	code: number;
	match: string;
	status: 'copy' | 'expand' | 'exists' | 'unsupported' | 'none';
	/** For 'expand': the exact rules it becomes (first 50), and how many. */
	expanded: Array<{ from: string; to: string }>;
	expands: number;
}

export interface MigrationResult {
	created: number;
	existing: number;
	unsupported: number;
	failed: number;
	expanded: number;
	partial: boolean;
	plan: string;
	dry_run: boolean;
}

export interface HopRule {
	source: string;
	label: string;
	id: string;
	from: string;
	to: string;
	match: string;
	edit: string;
}

export interface Hop {
	from: string;
	to: string;
	code: number;
	rule: HopRule;
}

export interface LiveHop {
	url: string;
	status: number | null;
	note: string;
}

export interface LiveResult {
	url: string;
	verdict: 'ok' | 'chain' | 'loop' | 'broken' | 'external' | 'error';
	hops: LiveHop[];
	checked_at: string;
}

export interface FixRule {
	source: string;
	label: string;
	id: string;
	from: string;
	to: string;
}

export interface Fix {
	/**
	 * retarget: point the rules to `to`; disable: switch them off; break: a loop, keep: a conflict,
	 * choose: the person points the rule to a URL or switches it off. See FixModal.
	 */
	action: 'retarget' | 'disable' | 'break' | 'keep' | 'choose';
	to?: string;
	rules: FixRule[];
	/** break: indexes in `rules` whose URL may be kept (nothing else redirects it); keep: rules that may stay. */
	candidates?: number[];
	/** Rules the fix relies on without changing them. */
	requires?: FixRule[];
}

/** What the person chose in the fix dialog; sent with the fix. */
export interface FixChoice {
	keep: number;
	mode: '' | 'retarget' | 'disable';
	to: string;
}

export interface Fixed {
	/** A fix by choice is stored as what was done: retarget or disable. */
	action: Exclude<Fix['action'], 'choose'>;
	changes: { source: string; id: string; from: string; result: 'retargeted' | 'disabled' | 'removed' }[];
	by: string;
	at: string;
}

export interface Issue {
	id: number;
	scan_id: number;
	type: IssueType;
	severity: Severity;
	source_url: string;
	target_url: string;
	plugins: string[];
	hops: Hop[];
	suggestion: string;
	live: LiveResult | null;
	fix: Fix | null;
	fixed: Fixed | null;
	is_new: boolean;
}

export interface Paged<T> {
	items: T[];
	total: number;
}

export interface NetworkSite {
	id: number;
	name: string;
	url: string;
	dashboard: string;
	active: boolean;
	latest: null | {
		finished_at: string | null;
		score: number;
		rule_count: number;
		issue_count: number;
		types: TypeCounts;
		status: ScanStatus;
	};
}

export interface BootData {
	mode: 'site' | 'network';
	name: string;
	version: string;
	retention: string;
	siteUrl: string;
	startOfWeek: number;
	timezone: string;
	wapuu: string;
	stateVersion: number;
	userId: number;
	/** Only on the site dashboard, and only while the walkthrough is switched on. */
	tour?: { version: string; seen: string; pending: boolean; start: string };
	canDropTables: boolean;
}

declare global {
	interface Window {
		onehopRedirectChecker?: BootData;
	}
}

export interface PresentUser {
	id: number;
	name: string;
	avatar: string;
}
