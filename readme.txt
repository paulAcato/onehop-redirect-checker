=== Onehop Redirect Checker ===
Contributors: paulacato
Tags: redirects, redirect loop, redirect chain, 301, seo
Requires at least: 6.9
Tested up to: 7.2
Requires PHP: 8.1
Stable tag: 1.4.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Finds redirect loops, chains and redirects you don't need, across every redirect plugin on the site at once, and helps you fix them.

== Description ==

Redirects pile up. A site that changed redirect plugins once or twice, or runs an SEO plugin next to a redirect plugin, ends up with rules that send visitors from A to B to C, rules that send them in circles, and rules that do nothing at all. Each plugin only knows its own rules, so none of them can see that its rule and another plugin's rule together form a loop.

Onehop Redirect Checker reads the rules of all supported redirect plugins, merges them into one graph and follows every rule to where it really ends.

= What it finds =

* **Loops**: including loops that run through several plugins (one plugin sends A to B, another sends B back to A).
* **Chains**: two or more hops before a page loads, with a suggestion to point the first URL straight at the final one.
* **Conflicts**: the same URL redirected to different targets by different rules.
* **Duplicates**: the same redirect defined twice.
* **Self-redirects**: source and target are the same URL (up to case, trailing slash or encoding).
* **Redundant rules**: WordPress already redirects the old slug of a post.
* **Hidden content**: a redirect on the URL of a published post or page.
* **Broken targets**: a final target that matches no post, page or term.
* **Invalid patterns**: regular expressions that never match.

Regex and wildcard rules are followed too.

= Supported redirect plugins =

* Redirection
* Yoast SEO Premium (redirect manager)
* Rank Math SEO (redirections module)
* Safe Redirect Manager
* Simple 301 Redirects
* 301 Redirects – Redirect Manager
* SEOPress (the redirect set on a post)
* Slim SEO (redirection module)
* SmartCrawl (URL redirection)
* The SEO Framework (the 301 redirect set on a post)

Onehop Redirect Checker is not affiliated with or endorsed by any of these plugins or their authors. Other plugins can be added through the `onehop_redirect_checker_sources` filter.

= Dashboard =

Under Tools → Onehop Redirect Checker:

* A health score, issues per type and their trend.
* Charts of the health score and of issues by severity over time.
* A searchable, filterable list of issues, each showing the full redirect path and which plugin owns every hop. Search with plain text or, with the .* switch, a regular expression (such as `^/blog/`). When a scan finds nothing, an "All clear" overview shows the checks it passed.
* **Verify live**: follows the real redirects of an issue over HTTP, on your own site only, to confirm what visitors get.
* **Fix**: for chains and loops, a dialog lists every rule it changes before anything is written. A chain is shortened by pointing each of its rules straight at the final URL. A loop has no end, so you choose the URL that should load: its rule is switched off and every other URL in the loop redirects straight to it. A conflict asks which rule to keep; a broken target asks for another URL on your site, or to switch the rule off.
* **Fix in one go**: every chain, and every duplicate, redundant, self-redirecting or invalid rule to switch off, in the current filter, after a list of what each one becomes. Each rule is checked against its plugin first; one that changed is skipped and reported.
* **Switch off rule**: a duplicate, self-redirect, redundant rule or rule hiding content is switched off, after you confirm it.
* **Leftover redirects**: a redirect plugin that is no longer active but still holds rules is detected. Review its rules in a dialog, then migrate them into an active redirect plugin, delete single rules, or delete all of its data (and, for plugins with their own tables, the tables). Regex, wildcard and prefix rules are migrated as they are where the other plugin supports them; into a plugin that only holds exact rules (Simple 301 Redirects, 301 Redirects), they are copied as exact rules for the URLs your site is known to have: published content, the sources and targets of other rules, and URLs from Redirection's 404 log. Only plain paths become rules (no spaces, control characters, markup or `*`), and what is migrated is exactly what the dialog listed: if anything changed meanwhile, you are asked to review it again. On a multisite network, only a network administrator can drop another plugin's tables.
* **Scan history** with a date picker (limited to the days that have scans) and sortable columns.
* **Scheduled scans**: daily, weekly (on the weekdays you pick) or monthly (on a day of the month or the last day), at the hours you pick, in the site's timezone.
* **Retention**: keep scans for a number of days, or keep only the newest number of scans. Old scans are removed every Sunday around 03:00 (and right after every scan when you keep a number of scans).
* **Quick walkthrough**: a short tour of the dashboard. It never starts by itself. Start it from the **Start walkthrough** link beside **Settings** on the Plugins screen, tagged **New** while there is something you have not seen, or from the link at the bottom of the dashboard. After an update that adds features, the link on the Plugins screen shows only what is new. Don't want it? Switch off **Walkthrough** under Schedule & retention, and both links go. In code, `define( 'ONEHOP_REDIRECT_CHECKER_DISABLE_WALKTHROUGH', true );` or the `onehop_redirect_checker_walkthrough` filter does the same.
* **Working together**: when other administrators have the dashboard open, you see who; when one of them (or a scheduled scan, WP-CLI or an AI client) changes something, your dashboard updates within about 15 seconds and says what happened. Settings you are editing are never overwritten.

Dates and times follow the site's date and time formats, timezone and language. When your computer runs on another timezone than the site, scheduled times also show your own clock. The dashboard follows your system's light or dark mode and its contrast preference, and was checked against WCAG 2.2 AA in all of them.

= From WP-CLI =

* `wp onehop-redirect-checker scan [--format=table|json|summary]` runs a scan and prints the issues.
* `wp onehop-redirect-checker scan --porcelain --fail-on=loop,conflict` prints only the health score and exits with code 1 when loops or conflicts exist, so a deploy pipeline can stop on them (`--fail-on=any` for every type).
* `wp onehop-redirect-checker purge-logs [--all]` removes old scan history.

= Abilities (WordPress 7.1+) =

Four abilities for the WordPress Abilities API, so AI clients connected through the MCP adapter can work with Onehop Redirect Checker for administrators (`manage_options`):

* `onehop-redirect-checker/run-scan`: runs a scan and returns the health score, counts per type and severity, and the most severe issues with their redirect path and a suggested fix.
* `onehop-redirect-checker/get-scan-results`: the same for the latest scan, without running a new one; optionally filtered by issue type.
* `onehop-redirect-checker/get-next-scan`: when the next scheduled scan runs, the schedule, and the retention policy.
* `onehop-redirect-checker/flush-logs`: asks to delete the scan history, the change log or both. An AI client can't delete anything with it: with `confirm: true` it files a request, and the logs are only deleted when an administrator approves that request on the dashboard (Tools → Onehop Redirect Checker). Requests expire after an hour.

They never return user data (e-mail addresses in rule strings are masked) and never change a redirect rule. They are not exposed on the abilities REST API.

= Changing other plugins' rules =

Onehop Redirect Checker only reads other plugins' rules, except when you choose **Apply fix**, **Migrate** or **Delete** for leftover rules:

* Before a fix is applied, the rule is read again; if it changed since the scan, nothing is changed.
* Rules are switched off where the plugin supports that (Redirection, Rank Math, Safe Redirect Manager, 301 Redirects, SEOPress, Slim SEO), so they can be switched back on there. Yoast SEO Premium, Simple 301 Redirects, SmartCrawl and The SEO Framework have no "off" state; there the rule is removed.
* Only plain URLs and paths are ever written into another plugin's storage.
* Migrating copies rules; the inactive plugin's data is left as it is until you delete it. A pattern copied as exact rules covers the URLs listed in the dialog, not URLs your site has never seen.
* Leftover data can only be deleted while its plugin is not active.
* Every change is written to a log with the rule before and after. One change runs at a time, never during a scan.

= Privacy =

Onehop Redirect Checker does not contact any external service. The live check only requests URLs on your own site. Scan history and the change log are stored in your site's database, are kept for the period you set (90 days by default). Deleting the plugin removes everything it stored, on every site of a network: its tables, settings, scheduled events and the walkthrough progress per user. Redirect rules it changed or migrated in other plugins belong to those plugins and stay.

= On multisite =

Each site has its own dashboard, history and schedule. Network administrators get an overview of the latest scan of every site under Network Admin → Settings → Onehop Redirect Checker.

= Source code =

The dashboard is built with React and TypeScript. The plugin ships only the built files in `dist/`, which are not minified, so they stay readable. The sources and build configuration are on GitHub: https://github.com/paulAcato/onehop-redirect-checker

To rebuild `dist/` from a clone of that repository with Node 24 or newer: `npm ci`, then `npm run build`.

== Installation ==

1. Install and activate the plugin.
2. Go to Tools → Onehop Redirect Checker and choose Run scan.

== Frequently Asked Questions ==

= Does it change my redirects on its own? =

No. Scans only read. Rules change only when you choose Fix, Switch off rule, Fix in one go or Migrate and confirm it.

= How does Fix break a loop? =

A loop has no end, so you choose which of its URLs should load as a page. Only URLs that no other rule redirects are offered, because another rule could otherwise take over and keep the loop going. That URL's rule is switched off and every other URL in the loop redirects straight to it. Afterwards, use Verify live to check that the URL shows a page. Loops made of pattern (regex, wildcard) rules have no automatic fix: change them in the plugin that owns them.

= Can I undo a fix? =

Switched-off rules can be switched back on in the plugin that owns them. For removed rules (Yoast SEO Premium, Simple 301 Redirects), the old rule is in the change log.

= Does the live check slow down my site? =

It requests at most 20 URLs per check, one at a time, with a 5-second timeout, only when you click it. Your redirect plugin may count these requests as hits.

= My scheduled scan did not run at the time I expected. =

Scheduled scans run in the site's timezone (Settings → General), not your computer's: the dashboard shows both when they differ. WordPress also only runs scheduled tasks when the site gets a visit; on a quiet site, set up a real cron job that calls wp-cron.php.

= Why are SmartCrawl's rules listed as leftovers while SmartCrawl is active? =

They are not: rules of an active plugin are never leftovers. When SmartCrawl's URL Redirection module (or Rank Math's or Slim SEO's redirect feature) is switched off, its rules redirect nothing and are left out of the scan.

= My site has thousands of redirects. =

Rules are read in batches and analysed within a time budget. If a scan reaches the budget, it is marked as partial.

== Screenshots ==

1. The dashboard: health score, issues per type and their trend.
2. An issue with its full redirect path and the plugin behind every hop.
3. Scan history and the schedule and retention settings.
4. The dashboard in every colour scheme: light, dark, and both with more contrast.
5. The charts in every colour scheme.
6. Leftover rules of an inactive plugin: review them, migrate them into an active plugin, or delete them.

== Changelog ==

= 1.4.0 =
* New: every issue type can be fixed from the dashboard. Conflicts: choose the rule to keep, the others are switched off. Broken targets: point the rule that ends on the missing page to another URL on your site, or switch it off. Invalid regular expressions: switch the rule off.
* New: a chain that runs into a loop, and chains or loops the automatic fix can't handle, can be fixed by pointing their first rule to a URL you choose.
* New: fix many issues in one go. The button above the issue list fixes every chain, and switches off every duplicate, redundant, self-redirecting or invalid rule, in the current filter, after showing what each one becomes.
* Issues with pattern rules (regular expression, prefix) get an "Edit in" button to the plugin that owns the rule.
* Rules by plugin lists only the active plugins; the other supported plugins are named in a tooltip.
* Dark mode: the labels in the fix dialogs are readable.

= 1.3.2 =
* The dashboard footer shows the plugin's version next to the WordPress version.
* Dark mode: the switches in the settings are visible again, off and on.
* Issues no longer make the page scroll sideways on narrow screens; long URLs wrap.

= 1.3.1 =
* Faster: front-end pages no longer read the plugin's settings from the database. Only wp-admin and WP-Cron check the scan schedule.
* Faster: SEOPress and The SEO Framework redirects are counted in the database instead of loading every redirecting post, and the count is no longer capped at 100,000.
* Faster scans: the posts of a batch are loaded in one query before their URLs are looked up (SEOPress, The SEO Framework, 301 Redirects and SmartCrawl).
* Accessibility: screen readers announce an error in the fix, migrate and approval dialogs once instead of twice.
* The health score label on the dashboard is one translatable sentence.
* The Dashboard widget stays light, like the rest of wp-admin, also when your system uses dark mode.

= 1.3.0 =
* New: Fix for loops. Choose which URL in the loop should load; its rule is switched off and every other URL in the loop redirects straight to it.
* Fix for chains now points every rule in the chain straight to the final URL, not only the first one, so each URL takes a single hop. The chains that started further along are marked fixed with it.
* A fix that changes several rules and fails partway puts back what it already changed, so you can apply it again.
* Both open a dialog that lists every rule they change, old and new target, before anything is written. Run a new scan to get these fixes on issues found before 1.3.0.
* The fix buttons are now primary buttons named after what they do: Fix, or Switch off rule.
* Fix: the first scan after activation no longer waits for WP-Cron, which on a quiet site, with a failing loopback request or with `DISABLE_WP_CRON` could take long or never happen. With `DISABLE_WP_CRON` it runs during activation; otherwise the dashboard or the Dashboard widget starts it when you open it.

= 1.2.1 =
* Applying a fix now takes the issue off the numbers straight away: the count of its type and severity, the issue total and the health score, on the dashboard, the Dashboard widget, in WP-CLI and for AI clients. You no longer need a new scan to see them change.
* Fix: with the dashboard open in more than one tab, a change you make in one tab (a scan, a fix, a migration, new settings) now shows in your other tabs straight away. Before, those tabs kept the old results until you reloaded them.

= 1.2.0 =
* The walkthrough no longer starts by itself, and the card beside the **Tools** menu is gone. Start it from the new **Start walkthrough** link beside **Settings** on the Plugins screen, tagged **New** until you have taken it, or from the link at the bottom of the dashboard.
* The walkthrough can be switched off under Schedule & retention, with the `ONEHOP_REDIRECT_CHECKER_DISABLE_WALKTHROUGH` constant, or with the `onehop_redirect_checker_walkthrough` filter.

= 1.1.0 =
* New: a Dashboard widget with the health score, the last scan date and a tile per issue type, each with its change since the last scan and a trend line. A tile opens that type in the issue list.
* The widget shows for administrators and for roles your SEO or redirect plugin lets manage its settings or redirects (Yoast SEO, Rank Math, SEOPress, Redirection, Safe Redirect Manager, The SEO Framework). Add more with the `onehop_redirect_checker_widget_capabilities` filter.
* New: activating the plugin runs a first scan in the background, so the dashboard and widget have results straight away.
* New: a month after you install the plugin (or update to 1.1.0), administrators are asked once, on the Dashboard and the plugin's screen, whether they would rate it on WordPress.org. "Maybe later" asks again a month later; "Don't ask again" means never.
* Fix: the dashboard no longer scrolls sideways on phones.
* Fix: on phones the walkthrough fits the screen, and the pointer to it sits at the bottom of the screen.

= 1.0.0 =
* First release: reads redirects from ten SEO and redirect plugins and finds loops, chains, conflicts, duplicates, self-redirects, redundant and hidden-content rules, broken targets and invalid patterns.
* Verify live, Apply fix, leftover detection with migration (patterns as exact rules where needed) and deletion, scheduled scans, retention by days or by number of scans.
* Regex search in the issue list, a versioned walkthrough, and live updates when other administrators change something.
* Log deletions requested by AI clients need an administrator's approval in wp-admin.
* WP-CLI commands and four abilities for the WordPress Abilities API.
