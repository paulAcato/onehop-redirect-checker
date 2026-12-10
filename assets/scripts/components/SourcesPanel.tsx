import { Button } from '@wordpress/components';
import { __, _n, sprintf } from '@wordpress/i18n';
import { info } from '@wordpress/icons';
import type { Summary } from '../api/types';
import { compact } from '../lib/format';
import { pluginColor } from '../lib/meta';

/** Rules per plugin: one whole split into parts, plus a legend that carries the numbers. */
export const SourcesPanel = ({ summary }: { summary: Summary }) => {
	const sources = summary.sources;
	const scanned = summary.latest?.totals.sources ?? {};
	const total = sources.reduce((sum, source) => sum + source.rules, 0);
	// Only active plugins are listed; the other supported ones are named in one line's tooltip.
	const active = sources.filter((source) => source.available);
	const inactive = sources.filter((source) => !source.available);
	const names = new Intl.ListFormat(document.documentElement.lang || undefined, { type: 'conjunction' }).format(inactive.map((source) => source.label));
	const about = sprintf(
		/* translators: %s: list of plugin names. */
		__('Also supported, and scanned once active: %s. Rules a deactivated plugin left behind are listed under Leftover redirects.', 'onehop-redirect-checker'),
		names
	);

	return (
		<section className="rdi-card rdi-sources" aria-labelledby="rdi-sources-title">
			<header className="rdi-card__header">
				<h2 id="rdi-sources-title">{__('Rules by plugin', 'onehop-redirect-checker')}</h2>
				<span className="rdi-card__meta">{sprintf(/* translators: %s: number of rules. */ _n('%s rule', '%s rules', total, 'onehop-redirect-checker'), compact(total))}</span>
			</header>

			<div className="rdi-segments" aria-hidden="true">
				{sources.filter((source) => source.rules > 0).map((source, index) => (
					<span key={source.slug} className="rdi-segments__part" style={{ flexGrow: source.rules, backgroundColor: pluginColor(source.slug, index) }} />
				))}
			</div>

			<ul className="rdi-legend">
				{active.map((source) => {
					const issues = scanned[source.slug]?.issues ?? 0;
					return (
						<li key={source.slug}>
							<span className="rdi-legend__swatch" style={{ backgroundColor: pluginColor(source.slug, sources.indexOf(source)) }} aria-hidden="true" />
							<span className="rdi-legend__name">{source.label}</span>
							<span className="rdi-legend__status">
								{issues ? sprintf(/* translators: %d: number of issues. */ _n('%d issue', '%d issues', issues, 'onehop-redirect-checker'), issues) : __('No issues', 'onehop-redirect-checker')}
							</span>
							<span className="rdi-legend__value">{compact(source.rules)}</span>
						</li>
					);
				})}
			</ul>

			{inactive.length > 0 && (
				<p className="rdi-legend__more">
					{sprintf(/* translators: %d: number of plugins. */ _n('%d more supported plugin is not active', '%d more supported plugins are not active', inactive.length, 'onehop-redirect-checker'), inactive.length)}
					<Button className="rdi-legend__info" size="small" icon={info} label={about} showTooltip />
				</p>
			)}
		</section>
	);
};
