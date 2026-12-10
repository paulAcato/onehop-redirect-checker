import { Button, Modal, RadioControl, TextControl } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __, _n, _x, sprintf } from '@wordpress/i18n';
import type { Fix, FixChoice, FixRule } from '../api/types';

/** Plugins without an "off" state: switching a rule off removes it there. */
export const NO_DISABLE = ['yoast', 'simple-301'];

interface Change {
	rule: FixRule;
	/** New target, or null when the rule is switched off. */
	to: string | null;
	/** Already points there, or stays as it is: nothing is written. */
	unchanged: boolean;
}

interface Props {
	fix: Fix;
	busy: boolean;
	error: string | null;
	onApply: (choice: FixChoice) => void;
	onClose: () => void;
}

/**
 * What each rule becomes. A chain points every rule to the end; a loop to the URL that is kept; a
 * conflict keeps one rule and switches the others off; a fix by choice does what the person picked.
 */
const changes = (fix: Fix, choice: FixChoice): Change[] => {
	switch (fix.action) {
		case 'break': {
			const to = fix.rules[choice.keep].from.trim();
			return fix.rules.map((rule, index) => (index === choice.keep ? { rule, to: null, unchanged: false } : { rule, to, unchanged: rule.to === to }));
		}
		case 'keep':
			return fix.rules.map((rule, index) => (index === choice.keep ? { rule, to: rule.to, unchanged: true } : { rule, to: null, unchanged: false }));
		case 'choose':
			return fix.rules.map((rule) => ('disable' === choice.mode ? { rule, to: null, unchanged: false } : { rule, to: choice.to.trim(), unchanged: rule.to === choice.to.trim() }));
		default: {
			const to = fix.to ?? '';
			return [
				...fix.rules.map((rule) => ({ rule, to, unchanged: rule.to === to })),
				...(fix.requires ?? []).map((rule) => ({ rule, to: rule.to, unchanged: true })),
			];
		}
	}
};

const switchOffLabel = (rule: FixRule): string => (NO_DISABLE.includes(rule.source) ? __('Removed (kept in the change log)', 'onehop-redirect-checker') : __('Switched off', 'onehop-redirect-checker'));

const titles = (): Record<string, string> => ({
	break: __('Break the redirect loop', 'onehop-redirect-checker'),
	keep: __('Keep one rule', 'onehop-redirect-checker'),
	choose: __('Fix the rule', 'onehop-redirect-checker'),
	retarget: __('Shorten the redirect chain', 'onehop-redirect-checker'),
});

const intro = (fix: Fix): string => {
	switch (fix.action) {
		case 'break':
			return __('A loop has no end, so choose the URL that should load as a page. Its redirect is switched off, and every other URL in the loop redirects straight to it.', 'onehop-redirect-checker');
		case 'keep':
			return __('These rules send the same URL to different targets. Choose the rule to keep; the others are switched off.', 'onehop-redirect-checker');
		case 'choose':
			return sprintf(
				/* translators: %s: source URL of the rule. */
				__('Point the rule for %s to a page that loads, or switch it off.', 'onehop-redirect-checker'),
				fix.rules[0].from
			);
		default:
			return sprintf(
				/* translators: %s: final URL. */
				__('Point every URL in this chain straight to %s, so each one takes a single hop.', 'onehop-redirect-checker'),
				fix.to ?? ''
			);
	}
};

/**
 * Fix after seeing every rule it changes. A chain has an end: every rule points straight to it. A
 * loop has none, so the person picks the URL that should load. A conflict needs the rule to keep.
 * A fix by choice (a broken target, a chain into a loop) asks for a new URL or the switch-off.
 */
export const FixModal = ({ fix, busy, error, onApply, onClose }: Props) => {
	const candidates = fix.candidates ?? [];
	const [choice, setChoice] = useState<FixChoice>({ keep: candidates[0] ?? 0, mode: 'choose' === fix.action ? 'retarget' : '', to: '' });
	const update = (part: Partial<FixChoice>) => setChoice((current) => ({ ...current, ...part }));
	const rows = changes(fix, choice);
	const typing = 'choose' === fix.action && 'retarget' === choice.mode;
	const writes = typing && !choice.to.trim() ? 0 : rows.filter((row) => !row.unchanged).length;
	const [rule] = fix.rules;

	return (
		<Modal title={titles()[fix.action] ?? titles().retarget} onRequestClose={() => !busy && onClose()} size="medium" className="rdi-migrate rdi-fix">
			<p className="rdi-migrate__intro">{intro(fix)}</p>

			{'break' === fix.action && (
				<RadioControl
					className="rdi-fix__keep"
					label={__('URL that should load', 'onehop-redirect-checker')}
					selected={String(choice.keep)}
					options={candidates.map((index) => ({ label: fix.rules[index].from, value: String(index) }))}
					onChange={(value: string) => update({ keep: Number(value) })}
				/>
			)}

			{'keep' === fix.action && (
				<RadioControl
					className="rdi-fix__keep"
					label={__('Rule to keep', 'onehop-redirect-checker')}
					selected={String(choice.keep)}
					options={candidates.map((index) => ({
						label: sprintf(/* translators: 1: target URL of a redirect rule, 2: plugin. */ __('%1$s (%2$s)', 'onehop-redirect-checker'), fix.rules[index].to, fix.rules[index].label),
						value: String(index),
					}))}
					onChange={(value: string) => update({ keep: Number(value) })}
				/>
			)}

			{'choose' === fix.action && (
				<>
					<RadioControl
						className="rdi-fix__keep"
						label={__('What to do', 'onehop-redirect-checker')}
						selected={choice.mode}
						options={[
							{ label: __('Point it to another URL', 'onehop-redirect-checker'), value: 'retarget' },
							{ label: NO_DISABLE.includes(rule.source) ? __('Remove the rule', 'onehop-redirect-checker') : __('Switch the rule off', 'onehop-redirect-checker'), value: 'disable' },
						]}
						onChange={(value: string) => update({ mode: value as FixChoice['mode'] })}
					/>
					{typing && (
						<TextControl
							__next40pxDefaultSize
							className="rdi-fix__to"
							type="text"
							inputMode="url"
							spellCheck={false}
							autoComplete="off"
							label={__('New target', 'onehop-redirect-checker')}
							help={__('A path such as /contact/, or a full URL on this site. Use “Verify live” afterwards to check it loads.', 'onehop-redirect-checker')}
							value={choice.to}
							onChange={(value: string) => update({ to: value })}
						/>
					)}
				</>
			)}

			<div className="rdi-table-wrap" role="region" aria-label={__('Changes', 'onehop-redirect-checker')} tabIndex={0}>
				<table className="rdi-table rdi-migrate__table">
					<thead>
						<tr>
							<th scope="col">{_x('From', 'table column: source URL of a redirect rule', 'onehop-redirect-checker')}</th>
							<th scope="col">{_x('To', 'table column: target URL of a redirect rule', 'onehop-redirect-checker')}</th>
							<th scope="col">{__('Plugin', 'onehop-redirect-checker')}</th>
						</tr>
					</thead>
					<tbody>
						{rows.map(({ rule: row, to, unchanged }) => (
							<tr key={`${row.source}:${row.id}`}>
								<td><code>{row.from}</code></td>
								<td>
									{null === to ? (
										<span className="rdi-migrate__status is-unsupported">{switchOffLabel(row)}</span>
									) : unchanged ? (
										<>
											<code>{to}</code> <span className="rdi-migrate__status is-none">{__('(stays)', 'onehop-redirect-checker')}</span>
										</>
									) : (
										<>
											<del><code>{row.to}</code></del> {to ? <code>{to}</code> : <span className="rdi-migrate__status is-none">{__('(enter a URL)', 'onehop-redirect-checker')}</span>}
										</>
									)}
								</td>
								<td>{row.label}</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>

			{'break' === fix.action && (
				<p className="rdi-fix__note">{__('Afterwards, use “Verify live” to check that the chosen URL shows a page.', 'onehop-redirect-checker')}</p>
			)}

			{error && <p className="rdi-migrate__error">{error}</p>}

			<div className="rdi-migrate__footer">
				<div className="rdi-migrate__buttons">
					<Button __next40pxDefaultSize variant="tertiary" disabled={busy} accessibleWhenDisabled onClick={onClose}>
						{__('Cancel', 'onehop-redirect-checker')}
					</Button>
					<Button __next40pxDefaultSize variant="primary" isBusy={busy} disabled={busy || !writes} accessibleWhenDisabled onClick={() => onApply(choice)}>
						{busy
							? __('Applying…', 'onehop-redirect-checker')
							: sprintf(/* translators: %d: number of rules. */ _n('Change %d rule', 'Change %d rules', writes, 'onehop-redirect-checker'), writes)}
					</Button>
				</div>
			</div>
		</Modal>
	);
};
