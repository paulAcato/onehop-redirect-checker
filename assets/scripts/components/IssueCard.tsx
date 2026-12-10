import { Button } from '@wordpress/components';
import { useEffect, useRef, useState } from '@wordpress/element';
import { speak } from '@wordpress/a11y';
import { __, _n, _x, sprintf } from '@wordpress/i18n';
import { pencil, seen, tool } from '@wordpress/icons';
import { invalidate, errorMessage, isAbort, route } from '../api/client';
import { useMutation } from '../api/hooks';
import type { Fix, FixChoice, Fixed, Issue, LiveResult as Result } from '../api/types';
import { relative, safeHref } from '../lib/format';
import { typeMeta } from '../lib/meta';
import { FixModal, NO_DISABLE } from './FixModal';
import { HopPath } from './HopPath';
import { LiveResult } from './LiveResult';
import { SeverityBadge } from './SeverityBadge';

/** Fixes that change several rules or need a choice are reviewed in a modal; a switch-off inline. */
const inModal = (fix: Fix): boolean => 'disable' !== fix.action;

/** What a switch-off fix will do, in words, for the inline confirmation. */
const describe = (fix: Fix): string => {
	const [first] = fix.rules;
	if (fix.rules.length > 1) {
		return sprintf(/* translators: %d: number of rules. */ _n('Switch off %d duplicate rule?', 'Switch off %d duplicate rules?', fix.rules.length, 'onehop-redirect-checker'), fix.rules.length);
	}
	return NO_DISABLE.includes(first.source)
		? sprintf(/* translators: 1: source URL, 2: plugin. */ __('Remove the rule for %1$s from %2$s? It has no off switch; the old rule is kept in the change log.', 'onehop-redirect-checker'), first.from, first.label)
		: sprintf(/* translators: 1: source URL, 2: plugin. */ __('Switch off the rule for %1$s in %2$s? You can switch it back on there.', 'onehop-redirect-checker'), first.from, first.label);
};

const siteUrl = window.onehopRedirectChecker?.siteUrl ?? window.location.origin;

/** Without an automatic fix (pattern rules, plugins we can't write): where to edit the first rule. */
const editLink = (issue: Issue): { href: string; label: string } | null => {
	const hop = issue.hops.find((item) => item.rule.edit);
	const href = hop ? safeHref(hop.rule.edit, siteUrl) : undefined;
	return hop && href ? { href, label: hop.rule.label } : null;
};

const fixLabel = (fix: Fix): string => (inModal(fix) ? _x('Fix', 'button: fix a redirect issue', 'onehop-redirect-checker') : __('Switch off rule', 'onehop-redirect-checker'));

export const IssueCard = ({ issue }: { issue: Issue }) => {
	const [live, setLive] = useState<Result | null>(issue.live);
	const [fixed, setFixed] = useState<Fixed | null>(issue.fixed);
	const [confirming, setConfirming] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const check_ = useMutation<Result[]>();
	const apply = useMutation<Fixed>();
	const meta = typeMeta(issue.type);
	const edit = issue.fix ? null : editLink(issue);
	const errorId = `rdi-issue-error-${issue.id}`;

	// Keep focus where the user is when the inline confirmation swaps the buttons (2.4.3).
	const triggerRef = useRef<HTMLButtonElement>(null);
	const applyRef = useRef<HTMLButtonElement>(null);
	const fixedRef = useRef<HTMLParagraphElement>(null);
	const returnFocus = useRef(false);
	useEffect(() => {
		if (fixed) {
			fixedRef.current?.focus();
		} else if (confirming) {
			applyRef.current?.focus();
		} else if (returnFocus.current) {
			triggerRef.current?.focus();
		}
		returnFocus.current = false;
	}, [confirming, fixed]);
	const closeConfirm = () => {
		returnFocus.current = true;
		setConfirming(false);
	};

	const fail = (caught: unknown) => {
		if (isAbort(caught)) {
			return;
		}
		setError(errorMessage(caught));
		speak(errorMessage(caught), 'assertive');
	};

	const verify = async () => {
		setError(null);
		try {
			const [result] = await check_.run(route('/live-check'), 'POST', { issue_id: issue.id });
			setLive(result);
			invalidate('/issues');
			speak(__('Live check finished.', 'onehop-redirect-checker'), 'polite');
		} catch (caught) {
			fail(caught);
		}
	};

	const applyFix = async (choice: FixChoice = { keep: 0, mode: '', to: '' }) => {
		setError(null);
		try {
			const result = await apply.run(route(`/issues/${issue.id}/fix`), 'POST', { ...choice });
			setFixed(result);
			setConfirming(false);
			// The fix took the issue off the scan's counts and score: reload the tiles, charts and
			// list here, and in the other open tabs.
			invalidate();
			speak(__('Fix applied. The numbers are updated.', 'onehop-redirect-checker'), 'polite');
		} catch (caught) {
			// The modal stays open with the error, so the person sees what failed where they acted.
			if (!issue.fix || !inModal(issue.fix)) {
				closeConfirm();
			}
			fail(caught);
		}
	};

	return (
		<article className={`rdi-issue rdi-issue--${issue.severity}${fixed ? ' is-fixed' : ''}`} aria-labelledby={`rdi-issue-${issue.id}`}>
			<header className="rdi-issue__header">
				<SeverityBadge severity={issue.severity} />
				<h3 id={`rdi-issue-${issue.id}`} className="rdi-issue__title">
					<span className="rdi-issue__type">{meta.label}</span>
					<code className="rdi-issue__source">{issue.source_url}</code>
				</h3>
				{issue.is_new && !fixed && <span className="rdi-chip rdi-chip--new">{_x('New', 'issue status chip', 'onehop-redirect-checker')}</span>}
				{fixed && <span className="rdi-chip rdi-chip--fixed">{_x('Fixed', 'issue status chip', 'onehop-redirect-checker')}</span>}
				<span className="rdi-issue__hops-count">
					{sprintf(/* translators: %d: number of hops. */ _n('%d hop', '%d hops', issue.hops.length, 'onehop-redirect-checker'), issue.hops.length)}
				</span>
			</header>

			<HopPath hops={issue.hops} isLoop={'loop' === issue.type} />

			<p className="rdi-issue__suggestion">{issue.suggestion}</p>

			{fixed ? (
				<p className="rdi-issue__fixed" ref={fixedRef} tabIndex={-1}>
					{sprintf(
						/* translators: 1: who, 2: relative time. */
						__('Fixed by %1$s %2$s.', 'onehop-redirect-checker'),
						fixed.by,
						relative(fixed.at)
					)}
				</p>
			) : confirming && issue.fix && !inModal(issue.fix) ? (
				<div className="rdi-issue__confirm" role="group" aria-label={__('Confirm fix', 'onehop-redirect-checker')}>
					<span>{describe(issue.fix)}</span>
					<Button ref={applyRef} variant="primary" size="compact" isBusy={apply.busy} disabled={apply.busy} accessibleWhenDisabled onClick={() => applyFix()}>
						{apply.busy ? __('Applying…', 'onehop-redirect-checker') : __('Apply', 'onehop-redirect-checker')}
					</Button>
					<Button variant="tertiary" size="compact" disabled={apply.busy} accessibleWhenDisabled onClick={closeConfirm}>
						{__('Cancel', 'onehop-redirect-checker')}
					</Button>
				</div>
			) : (
				<footer className="rdi-issue__footer">
					<Button variant="secondary" size="compact" icon={seen} isBusy={check_.busy} disabled={check_.busy} accessibleWhenDisabled onClick={verify} aria-describedby={error ? errorId : undefined}>
						{check_.busy ? __('Checking…', 'onehop-redirect-checker') : __('Verify live', 'onehop-redirect-checker')}
					</Button>
					{issue.fix && (
						<Button ref={triggerRef} variant="primary" size="compact" icon={tool} onClick={() => setConfirming(true)} aria-describedby={error ? errorId : undefined}>
							{fixLabel(issue.fix)}
						</Button>
					)}
					{edit && (
						<Button variant="secondary" size="compact" icon={pencil} href={edit.href}>
							{sprintf(/* translators: %s: plugin name. */ __('Edit in %s', 'onehop-redirect-checker'), edit.label)}
						</Button>
					)}
					{error && !confirming && <span className="rdi-issue__error" id={errorId}>{error}</span>}
				</footer>
			)}

			{confirming && !fixed && issue.fix && inModal(issue.fix) && (
				<FixModal
					fix={issue.fix}
					busy={apply.busy}
					error={error}
					onApply={applyFix}
					onClose={() => {
						setError(null);
						closeConfirm();
					}}
				/>
			)}

			{live && <LiveResult result={live} />}
		</article>
	);
};
