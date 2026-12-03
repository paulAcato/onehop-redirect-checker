import { Button, CheckboxControl, Modal, SelectControl, Spinner } from '@wordpress/components';
import { useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { speak } from '@wordpress/a11y';
import { __, _n, _x, sprintf } from '@wordpress/i18n';
import { chevronDown, chevronUp } from '@wordpress/icons';
import { errorMessage, invalidate, isAbort, route } from '../api/client';
import { useMutation, useResource } from '../api/hooks';
import type { Leftover, LeftoverRule, MigrationResult } from '../api/types';

interface Target {
	slug: string;
	label: string;
}

interface Props {
	leftovers: Leftover[];
	targets: Target[];
}

const statusLabel = ({ status, expands }: LeftoverRule, target: string): string => ({
	copy: sprintf(/* translators: %s: plugin. */ __('Will be copied to %s', 'onehop-redirect-checker'), target),
	expand: sprintf(/* translators: 1: number of rules, 2: plugin. */ _n('Becomes %1$d exact rule in %2$s', 'Becomes %1$d exact rules in %2$s', expands, 'onehop-redirect-checker'), expands, target),
	exists: sprintf(/* translators: %s: plugin. */ __('Already in %s', 'onehop-redirect-checker'), target),
	unsupported: sprintf(/* translators: %s: plugin. */ __('%s can’t hold this rule', 'onehop-redirect-checker'), target),
	none: '—',
})[status];

/** One rule row, with an inline "Delete" confirmation. */
const RuleRow = ({ rule, slug, target }: { rule: LeftoverRule; slug: string; target: string }) => {
	const [confirming, setConfirming] = useState(false);
	const [expanded, setExpanded] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const remove = useMutation<{ deleted: boolean }>();
	const confirmRef = useRef<HTMLButtonElement>(null);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const back = useRef(false);

	useEffect(() => {
		if (confirming) {
			confirmRef.current?.focus();
		} else if (back.current) {
			triggerRef.current?.focus();
		}
		back.current = false;
	}, [confirming]);

	const onDelete = async () => {
		setError(null);
		try {
			await remove.run(route(`/leftovers/${slug}/rules/${encodeURIComponent(rule.id)}`, { from: rule.from }), 'DELETE');
			speak(sprintf(/* translators: %s: source URL. */ __('Deleted the rule for %s.', 'onehop-redirect-checker'), rule.from), 'polite');
			invalidate('/leftovers');
			invalidate('/summary');
		} catch (caught) {
			if (!isAbort(caught)) {
				back.current = true;
				setConfirming(false);
				setError(errorMessage(caught));
				speak(errorMessage(caught), 'assertive');
			}
		}
	};

	return (
		<>
		<tr>
			<td><code>{rule.from}</code></td>
			<td><code>{rule.to}</code></td>
			<td className="is-num">{rule.code}</td>
			<td>
				<span className={`rdi-migrate__status is-${rule.status}`}>{statusLabel(rule, target)}</span>
				{'expand' === rule.status && (
					<Button
						className="rdi-migrate__toggle"
						variant="link"
						aria-expanded={expanded}
						aria-controls={`rdi-expanded-${rule.id}`}
						onClick={() => setExpanded((value) => !value)}
					>
						{expanded ? __('Hide the exact rules', 'onehop-redirect-checker') : __('Show the exact rules', 'onehop-redirect-checker')}
					</Button>
				)}
			</td>
			<td className="rdi-migrate__actions">
				{confirming ? (
					<>
						<Button ref={confirmRef} variant="primary" isDestructive size="compact" isBusy={remove.busy} disabled={remove.busy} accessibleWhenDisabled onClick={onDelete}>
							{__('Delete', 'onehop-redirect-checker')}
						</Button>
						<Button variant="tertiary" size="compact" disabled={remove.busy} accessibleWhenDisabled onClick={() => { back.current = true; setConfirming(false); }}>
							{__('Cancel', 'onehop-redirect-checker')}
						</Button>
					</>
				) : (
					<Button
						ref={triggerRef}
						variant="tertiary"
						isDestructive
						size="compact"
						aria-label={sprintf(/* translators: %s: source URL. */ __('Delete the rule for %s', 'onehop-redirect-checker'), rule.from)}
						onClick={() => setConfirming(true)}
					>
						{__('Delete', 'onehop-redirect-checker')}
					</Button>
				)}
				{error && <span className="rdi-migrate__error">{error}</span>}
			</td>
		</tr>
		{'expand' === rule.status && (
			<tr id={`rdi-expanded-${rule.id}`} className="rdi-migrate__expanded" hidden={!expanded}>
				<td colSpan={5}>
					<p className="rdi-muted">
						{sprintf(/* translators: %s: plugin. */ __('%s only holds exact rules, so this pattern is copied for the URLs this site is known to have: published content, URLs from the 404 log, and the sources and targets of other rules.', 'onehop-redirect-checker'), target)}
					</p>
					<ul>
						{rule.expanded.map((one) => <li key={one.from}><code>{one.from}</code> → <code>{one.to}</code></li>)}
					</ul>
				</td>
			</tr>
		)}
		</>
	);
};

/** Everything about one inactive plugin's rules: what migrating does, per rule; delete one or all. */
const LeftoverModal = ({ leftover, targets, onClose }: { leftover: Leftover; targets: Target[]; onClose: () => void }) => {
	const [target, setTarget] = useState(targets[0]?.slug ?? '');
	const [confirmingPurge, setConfirmingPurge] = useState(false);
	const [dropTables, setDropTables] = useState(false);
	const [result, setResult] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const migrate = useMutation<MigrationResult>();
	const purge = useMutation<{ deleted: number }>();
	const purgeConfirmRef = useRef<HTMLButtonElement>(null);
	const targetLabel = targets.find((item) => item.slug === target)?.label ?? '';

	const { data, loading, error: loadError } = useResource<{ rules: LeftoverRule[]; total: number; plan: string; partial: boolean }>(route(`/leftovers/${leftover.slug}`, { to: target }));
	const counts = useMemo(() => {
		const tally = { copy: 0, exists: 0, unsupported: 0 };
		data?.rules.forEach((rule) => {
			if ('expand' === rule.status) {
				tally.copy += rule.expands;
			} else if (rule.status in tally) {
				tally[rule.status as keyof typeof tally] += 1;
			}
		});
		return tally;
	}, [data]);

	useEffect(() => {
		if (confirmingPurge) {
			purgeConfirmRef.current?.focus();
		}
	}, [confirmingPurge]);

	const report = (text: string, politeness: 'polite' | 'assertive' = 'polite') => {
		setResult(text);
		speak(text, politeness);
	};

	const onMigrate = async () => {
		setError(null);
		try {
			// The plan binds the run to this reviewed list; the server refuses if it changed meanwhile.
			const done = await migrate.run(route('/migrate'), 'POST', { from: leftover.slug, to: target, dry_run: false, plan: data?.plan ?? '' });
			invalidate();
			report(sprintf(/* translators: 1: number of rules, 2: plugin. */ _n('%1$d rule copied to %2$s. Run a scan to include it.', '%1$d rules copied to %2$s. Run a scan to include them.', done.created, 'onehop-redirect-checker'), done.created, targetLabel));
		} catch (caught) {
			if (!isAbort(caught)) {
				setError(errorMessage(caught));
				speak(errorMessage(caught), 'assertive');
				// The list changed under us: show the current one.
				invalidate(`/leftovers/${leftover.slug}`);
			}
		}
	};

	const onPurge = async () => {
		setError(null);
		try {
			const done = await purge.run(route(`/leftovers/${leftover.slug}`, { drop_tables: dropTables ? '1' : '' }), 'DELETE');
			invalidate();
			report(sprintf(/* translators: 1: number of rules, 2: plugin. */ _n('Deleted %1$d stored rule of %2$s.', 'Deleted %1$d stored rules of %2$s.', done.deleted, 'onehop-redirect-checker'), done.deleted, leftover.label));
			onClose();
		} catch (caught) {
			if (!isAbort(caught)) {
				setConfirmingPurge(false);
				setError(errorMessage(caught));
				speak(errorMessage(caught), 'assertive');
			}
		}
	};

	const rules = data?.rules ?? [];
	const nothingToMigrate = !targets.length || (data !== undefined && 0 === counts.copy);

	return (
		<Modal
			title={sprintf(/* translators: %s: plugin. */ __('Leftover rules of %s', 'onehop-redirect-checker'), leftover.label)}
			onRequestClose={onClose}
			size="large"
			className="rdi-migrate"
		>
			<p className="rdi-migrate__intro">
				{__('This plugin is not active, so these rules redirect nothing. Copy them into an active redirect plugin, or delete them.', 'onehop-redirect-checker')}
			</p>

			{targets.length > 0 && (
				<div className="rdi-migrate__target">
					<SelectControl
						__nextHasNoMarginBottom
						__next40pxDefaultSize
						label={__('Migrate to', 'onehop-redirect-checker')}
						value={target}
						options={targets.map((item) => ({ label: item.label, value: item.slug }))}
						onChange={(value: string) => setTarget(value)}
					/>
					{data && (
						<p className="rdi-migrate__summary" aria-live="off">
							{[
								sprintf(/* translators: %d: number of rules. */ _n('%d will be copied', '%d will be copied', counts.copy, 'onehop-redirect-checker'), counts.copy),
								counts.exists ? sprintf(/* translators: %d: number of rules. */ _n('%d already there', '%d already there', counts.exists, 'onehop-redirect-checker'), counts.exists) : '',
								counts.unsupported ? sprintf(/* translators: %d: number of rules. */ _n('%d not supported', '%d not supported', counts.unsupported, 'onehop-redirect-checker'), counts.unsupported) : '',
							].filter(Boolean).join(' · ')}
						</p>
					)}
				</div>
			)}

			{loadError && <div className="notice notice-error inline" role="alert"><p>{loadError}</p></div>}
			{data?.partial && (
				<div className="notice notice-warning inline"><p>{__('Not every pattern could be checked against all known URLs in time; some exact rules may be missing from this list.', 'onehop-redirect-checker')}</p></div>
			)}
			{loading && !data && <Spinner />}

			{rules.length > 0 && (
				<div className="rdi-table-wrap" role="region" aria-label={__('Stored rules', 'onehop-redirect-checker')} tabIndex={0}>
					<table className="rdi-table rdi-migrate__table">
						<thead>
							<tr>
								<th scope="col">{_x('From', 'table column: source URL of a redirect rule', 'onehop-redirect-checker')}</th>
								<th scope="col">{_x('To', 'table column: target URL of a redirect rule', 'onehop-redirect-checker')}</th>
								<th scope="col" className="is-num">{__('Code', 'onehop-redirect-checker')}</th>
								<th scope="col">{__('Migration', 'onehop-redirect-checker')}</th>
								<th scope="col"><span className="screen-reader-text">{__('Actions', 'onehop-redirect-checker')}</span></th>
							</tr>
						</thead>
						<tbody>
							{rules.map((rule) => <RuleRow key={rule.id} rule={rule} slug={leftover.slug} target={targetLabel} />)}
						</tbody>
					</table>
				</div>
			)}

			{result && <p className="rdi-migrate__result">{result}</p>}
			{error && <p className="rdi-migrate__error">{error}</p>}

			<div className="rdi-migrate__footer">
				{confirmingPurge ? (
					<div className="rdi-migrate__confirm">
						<p>
							{sprintf(
								/* translators: 1: number of rules, 2: plugin. */
								_n('Permanently delete %1$d stored rule of %2$s? This cannot be undone.', 'Permanently delete %1$d stored rules of %2$s? This cannot be undone.', data?.total ?? leftover.rules, 'onehop-redirect-checker'),
								data?.total ?? leftover.rules,
								leftover.label
							)}
						</p>
						{leftover.tables > 0 && (window.onehopRedirectChecker?.canDropTables ?? false) && (
							<CheckboxControl
								__nextHasNoMarginBottom
								label={sprintf(/* translators: %s: plugin. */ __('Also drop the redirect tables of %s', 'onehop-redirect-checker'), leftover.label)}
								help={__('Only when you don’t plan to activate it again; it would have to set up its tables anew.', 'onehop-redirect-checker')}
								checked={dropTables}
								onChange={setDropTables}
							/>
						)}
						<div className="rdi-migrate__buttons">
							<Button __next40pxDefaultSize variant="tertiary" disabled={purge.busy} accessibleWhenDisabled onClick={() => setConfirmingPurge(false)}>
								{__('Cancel', 'onehop-redirect-checker')}
							</Button>
							<Button ref={purgeConfirmRef} __next40pxDefaultSize variant="primary" isDestructive isBusy={purge.busy} disabled={purge.busy} accessibleWhenDisabled onClick={onPurge}>
								{dropTables ? __('Delete rules and tables', 'onehop-redirect-checker') : __('Delete rules', 'onehop-redirect-checker')}
							</Button>
						</div>
					</div>
				) : (
					<div className="rdi-migrate__buttons">
						{!nothingToMigrate && (
							<Button __next40pxDefaultSize variant="tertiary" isDestructive onClick={() => setConfirmingPurge(true)}>
								{__('Delete all data', 'onehop-redirect-checker')}
							</Button>
						)}
						{nothingToMigrate ? (
							<Button __next40pxDefaultSize variant="primary" isDestructive disabled={!data} accessibleWhenDisabled onClick={() => setConfirmingPurge(true)}>
								{__('Delete data', 'onehop-redirect-checker')}
							</Button>
						) : (
							<Button __next40pxDefaultSize variant="primary" isBusy={migrate.busy} disabled={migrate.busy || !data} accessibleWhenDisabled onClick={onMigrate}>
								{sprintf(/* translators: %d: number of rules. */ _n('Migrate %d rule', 'Migrate %d rules', counts.copy, 'onehop-redirect-checker'), counts.copy)}
							</Button>
						)}
					</div>
				)}
			</div>
		</Modal>
	);
};

/** Inactive redirect plugins that still hold rules: those redirect nothing until migrated. */
/** Rows shown before the list folds. */
const FOLD = 3;

export const Leftovers = ({ leftovers, targets }: Props) => {
	const [open, setOpen] = useState<string | null>(null);
	const [expanded, setExpanded] = useState(false);
	const triggers = useRef<Record<string, HTMLButtonElement | null>>({});
	const current = leftovers.find((leftover) => leftover.slug === open);

	if (!leftovers.length) {
		return null;
	}

	const close = () => {
		const slug = open;
		setOpen(null);
		// Back to the button that opened it (the row may be gone after a delete).
		window.requestAnimationFrame(() => (slug && triggers.current[slug]) ? triggers.current[slug]?.focus() : document.getElementById('rdi-leftovers-title')?.focus());
	};

	return (
		<section className="rdi-card rdi-leftovers" aria-labelledby="rdi-leftovers-title">
			<header className="rdi-card__header">
				<h2 id="rdi-leftovers-title" tabIndex={-1}>{__('Leftover redirects', 'onehop-redirect-checker')}</h2>
				<span className="rdi-card__meta">{__('These plugins are not active, so their rules redirect nothing.', 'onehop-redirect-checker')}</span>
			</header>
			<ul className="rdi-leftovers__list" id="rdi-leftovers-list">
				{(expanded ? leftovers : leftovers.slice(0, FOLD)).map((leftover) => (
					<li key={leftover.slug} className="rdi-leftovers__row">
						<div className="rdi-leftovers__what">
							<strong>{leftover.label}</strong>
							<span className="rdi-muted">
								{sprintf(/* translators: %d: number of rules. */ _n('Not active · %d stored rule', 'Not active · %d stored rules', leftover.rules, 'onehop-redirect-checker'), leftover.rules)}
							</span>
						</div>
						<Button
							ref={(node: HTMLButtonElement | null) => { triggers.current[leftover.slug] = node; }}
							__next40pxDefaultSize
							variant="secondary"
							onClick={() => setOpen(leftover.slug)}
						>
							{__('Review rules', 'onehop-redirect-checker')}
						</Button>
					</li>
				))}
			</ul>
			{leftovers.length > FOLD && (
				<Button
					className="rdi-leftovers__toggle"
					variant="link"
					icon={expanded ? chevronUp : chevronDown}
					iconPosition="right"
					iconSize={20}
					aria-expanded={expanded}
					aria-controls="rdi-leftovers-list"
					onClick={() => setExpanded((value) => !value)}
				>
					{expanded
						? __('Show fewer', 'onehop-redirect-checker')
						: sprintf(/* translators: %d: number of plugins with leftover rules. */ __('Show all %d', 'onehop-redirect-checker'), leftovers.length)}
				</Button>
			)}
			{current && <LeftoverModal leftover={current} targets={targets} onClose={close} />}
		</section>
	);
};
