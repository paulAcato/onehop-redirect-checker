import { Button, Modal } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { speak } from '@wordpress/a11y';
import { __, _n, sprintf } from '@wordpress/i18n';
import { tool } from '@wordpress/icons';
import { errorMessage, invalidate, isAbort, route } from '../api/client';
import { useMutation, useResource } from '../api/hooks';
import type { Fix, IssueType } from '../api/types';
import { typeMeta } from '../lib/meta';

interface Item {
	id: number;
	type: IssueType;
	source_url: string;
	fix: Fix;
}

interface Result {
	fixed: number[];
	failed: { id: number; message: string }[];
}

interface Props {
	/** The issue list's filter: the same issues are offered. */
	query: Record<string, string | number | string[] | undefined>;
}

/** What one fix does, in words. */
const outcome = (fix: Fix): string => {
	const count = fix.rules.length;
	return 'retarget' === fix.action
		? sprintf(/* translators: 1: number of rules, 2: final URL. */ _n('%1$d rule points straight to %2$s', '%1$d rules point straight to %2$s', count, 'onehop-redirect-checker'), count, fix.to ?? '')
		: sprintf(/* translators: %d: number of rules. */ _n('%d rule switched off', '%d rules switched off', count, 'onehop-redirect-checker'), count);
};

/**
 * Fix in one go every open issue in the list's filter whose fix needs no choice (chains, and rules
 * to switch off). Issues that ask for a choice, and content a redirect hides, are fixed one by one.
 */
export const BulkFix = ({ query }: Props) => {
	const { data } = useResource<{ items: Item[] }>(route('/issues/bulk-fix', query));
	const apply = useMutation<Result>();
	// The list as it was when the dialog opened: refreshing data must not change what is applied.
	const [items, setItems] = useState<Item[] | null>(null);
	const [result, setResult] = useState<Result | null>(null);
	const [error, setError] = useState<string | null>(null);
	const count = data?.items.length ?? 0;

	if (!count && !items) {
		return null;
	}

	const close = () => {
		if (apply.busy) {
			return;
		}
		setItems(null);
		setResult(null);
		setError(null);
	};

	const run = async () => {
		if (!items) {
			return;
		}
		setError(null);
		try {
			const done = await apply.run(route('/issues/bulk-fix'), 'POST', { ids: items.map((item) => item.id) });
			setResult(done);
			// Counts, score, charts and the list changed, here and in the other open tabs.
			invalidate();
			speak(
				sprintf(/* translators: 1: issues fixed, 2: issues that failed. */ __('Fixed: %1$d. Not fixed: %2$d.', 'onehop-redirect-checker'), done.fixed.length, done.failed.length),
				'polite'
			);
		} catch (caught) {
			if (!isAbort(caught)) {
				setError(errorMessage(caught));
				speak(errorMessage(caught), 'assertive');
			}
		}
	};

	const label = (id: number) => items?.find((item) => item.id === id)?.source_url ?? String(id);

	return (
		<>
			<Button variant="secondary" size="compact" icon={tool} onClick={() => data && setItems(data.items)} disabled={!count} accessibleWhenDisabled>
				{sprintf(/* translators: %d: number of issues. */ _n('Fix %d issue in one go', 'Fix %d issues in one go', count, 'onehop-redirect-checker'), count)}
			</Button>

			{items && (
				<Modal title={__('Fix in one go', 'onehop-redirect-checker')} onRequestClose={close} size="medium" className="rdi-migrate rdi-bulk-fix">
					{result ? (
						<>
							<p className="rdi-migrate__intro">
								{sprintf(/* translators: %d: number of issues. */ _n('%d issue fixed.', '%d issues fixed.', result.fixed.length, 'onehop-redirect-checker'), result.fixed.length)}
							</p>
							{result.failed.length > 0 && (
								<>
									<p>{__('These were not changed. Run a new scan and try again, or fix them one by one:', 'onehop-redirect-checker')}</p>
									<ul className="rdi-bulk-fix__list">
										{result.failed.map((failure) => (
											<li key={failure.id}>
												<code>{label(failure.id)}</code> {failure.message}
											</li>
										))}
									</ul>
								</>
							)}
							<div className="rdi-migrate__footer">
								<div className="rdi-migrate__buttons">
									<Button __next40pxDefaultSize variant="primary" onClick={close}>
										{__('Close', 'onehop-redirect-checker')}
									</Button>
								</div>
							</div>
						</>
					) : (
						<>
							<p className="rdi-migrate__intro">
								{__('These fixes need no choice: chains point straight to their end; duplicate, redundant and self-redirecting rules and invalid regular expressions are switched off. Each rule is checked against its plugin first. Issues that need a choice are fixed one by one.', 'onehop-redirect-checker')}
							</p>
							<ul className="rdi-bulk-fix__list">
								{items.map((item) => (
									<li key={item.id}>
										<span className="rdi-bulk-fix__type">{typeMeta(item.type).label}</span> <code>{item.source_url}</code>
										<span className="rdi-bulk-fix__outcome">{outcome(item.fix)}</span>
									</li>
								))}
							</ul>
							{error && <p className="rdi-migrate__error">{error}</p>}
							<div className="rdi-migrate__footer">
								<div className="rdi-migrate__buttons">
									<Button __next40pxDefaultSize variant="tertiary" disabled={apply.busy} accessibleWhenDisabled onClick={close}>
										{__('Cancel', 'onehop-redirect-checker')}
									</Button>
									<Button __next40pxDefaultSize variant="primary" isBusy={apply.busy} disabled={apply.busy} accessibleWhenDisabled onClick={run}>
										{apply.busy
											? __('Applying…', 'onehop-redirect-checker')
											: sprintf(/* translators: %d: number of issues. */ _n('Fix %d issue', 'Fix %d issues', items.length, 'onehop-redirect-checker'), items.length)}
									</Button>
								</div>
							</div>
						</>
					)}
				</Modal>
			)}
		</>
	);
};
