<?php
/**
 * Applies an issue's automatic fix to the plugin that owns the rule.
 *
 * @package Onehop\RedirectChecker
 */

namespace Onehop\RedirectChecker\Includes;

use Onehop\RedirectChecker\Includes\Analysis\Analyzer;
use Onehop\RedirectChecker\Includes\Sources\Registry;
use Onehop\RedirectChecker\Includes\Sources\Writable;

defined( 'ABSPATH' ) || exit;

/**
 * Every rule is re-read and compared with what the scan saw before anything is written: a rule
 * that changed (or disappeared) since the scan refuses the whole fix. Each change is logged.
 */
final class Fixer {

	/**
	 * One write at a time: fixes, migrations and deletions share this lock (also used by Migrator).
	 */
	const LOCK = 'onehop_redirect_checker_write_lock';

	/**
	 * Fixes that need no choice, so they can be applied to many issues in one go.
	 */
	const BULK_ACTIONS = [ 'retarget', 'disable' ];

	/**
	 * Most issues fixed in one go.
	 */
	const BULK_MAX = 200;

	/**
	 * Whether an issue can be fixed in one go with others: open, with a fix that needs no choice.
	 * Not content a redirect hides: whether to remove the redirect or unpublish is the person's
	 * call (also left out by Log_Repository::bulk_fixable()).
	 *
	 * @param array $issue Issue as Log_Repository returns it.
	 *
	 * @return bool
	 */
	public static function is_bulkable( array $issue ): bool {
		return empty( $issue['fixed'] ) && Analyzer::TYPE_SHADOW !== ( $issue['type'] ?? '' ) && is_array( $issue['fix'] ?? null ) && in_array( $issue['fix']['action'] ?? '', self::BULK_ACTIONS, true );
	}

	/**
	 * Apply the fixes of several issues in one go, one write lock for all. Each is checked against
	 * the plugin as for a single fix; one that fails doesn't stop the others. An issue that an
	 * earlier fix in the batch closed (a chain shortened with a longer one) counts as fixed.
	 *
	 * @param int[] $issue_ids Issue IDs (at most BULK_MAX), in the order to apply them.
	 *
	 * @return array{fixed:int[], failed:array<int, array{id:int, message:string}>}
	 *
	 * @throws \RuntimeException When another change or a scan is running.
	 */
	public static function apply_many( array $issue_ids ): array {
		if ( Scanner::is_running() || ! Lock::acquire( self::LOCK, 10 * MINUTE_IN_SECONDS ) ) {
			throw new \RuntimeException( __( 'Another change or a scan is running. Try again in a moment.', 'onehop-redirect-checker' ), 409 ); // phpcs:ignore WordPress.Security.EscapeOutput.ExceptionNotEscaped -- Shown as text.
		}

		$fixed  = [];
		$failed = [];
		try {
			foreach ( array_slice( array_unique( array_map( 'intval', $issue_ids ) ), 0, self::BULK_MAX ) as $issue_id ) {
				$issue = Log_Repository::issue( $issue_id );
				if ( $issue && ! empty( $issue['fixed'] ) ) {
					$fixed[] = $issue_id;
					continue;
				}
				if ( ! $issue || ! self::is_bulkable( $issue ) ) {
					$failed[] = [
						'id'      => $issue_id,
						'message' => __( 'This issue needs a choice. Fix it on its own.', 'onehop-redirect-checker' ),
					];
					continue;
				}

				try {
					self::apply_locked( $issue_id, 0, '', '' );
					$fixed[] = $issue_id;
				} catch ( \RuntimeException $error ) {
					$failed[] = [
						'id'      => $issue_id,
						'message' => $error->getMessage(),
					];
				}
			}
		} finally {
			Lock::release( self::LOCK );
		}

		return [
			'fixed'  => $fixed,
			'failed' => $failed,
		];
	}

	/**
	 * Apply the fix of an issue.
	 *
	 * @param int    $issue_id Issue ID.
	 * @param int    $keep     Loop fix (break): index in the fix's rules of the rule whose source URL
	 *                         becomes the page that loads. Conflict fix (keep): index of the rule that
	 *                         stays. Ignored by the other fixes.
	 * @param string $mode     Fix by choice (choose): `retarget` (to $to) or `disable`.
	 * @param string $to       Fix by choice, retarget: URL on this site the rule should point to.
	 *
	 * @return array{action:string, changes:array[]} What was done.
	 *
	 * @throws \RuntimeException When there is nothing to fix, the rules changed, or a write failed.
	 */
	public static function apply( int $issue_id, int $keep = 0, string $mode = '', string $to = '' ): array {
		if ( Scanner::is_running() || ! Lock::acquire( self::LOCK, 2 * MINUTE_IN_SECONDS ) ) {
			throw new \RuntimeException( __( 'Another change or a scan is running. Try again in a moment.', 'onehop-redirect-checker' ), 409 ); // phpcs:ignore WordPress.Security.EscapeOutput.ExceptionNotEscaped -- Shown as text.
		}

		try {
			return self::apply_locked( $issue_id, $keep, $mode, $to );
		} finally {
			Lock::release( self::LOCK );
		}
	}

	/**
	 * Apply the fix while holding the write lock (the "already applied" check included).
	 *
	 * @param int    $issue_id Issue ID.
	 * @param int    $keep     See apply().
	 * @param string $mode     See apply().
	 * @param string $to       See apply().
	 *
	 * @return array{action:string, changes:array[]}
	 *
	 * @throws \RuntimeException See apply().
	 */
	private static function apply_locked( int $issue_id, int $keep, string $mode, string $to ): array {
		$issue = Log_Repository::issue( $issue_id );
		$fix   = $issue['fix'] ?? null;

		// phpcs:disable WordPress.Security.EscapeOutput.ExceptionNotEscaped -- Messages are shown as text (JSON/React).
		if ( ! $issue || ! is_array( $fix ) || empty( $fix['rules'] ) || ! in_array( $fix['action'] ?? '', [ 'retarget', 'disable', 'break', 'keep', 'choose' ], true ) ) {
			throw new \RuntimeException( __( 'This issue has no automatic fix.', 'onehop-redirect-checker' ), 400 );
		}

		// Only a URL that nothing else redirects once its rule is off (Analyzer::loop_fix()).
		if ( 'break' === $fix['action'] && ( ! isset( $fix['rules'][ $keep ] ) || ! in_array( $keep, (array) ( $fix['candidates'] ?? [] ), true ) ) ) {
			throw new \RuntimeException( __( 'Choose the URL that should load.', 'onehop-redirect-checker' ), 400 );
		}

		// Only a rule that may stay (Analyzer::conflict_fix()).
		if ( 'keep' === $fix['action'] && ( ! isset( $fix['rules'][ $keep ] ) || ! in_array( $keep, (array) ( $fix['candidates'] ?? [] ), true ) ) ) {
			throw new \RuntimeException( __( 'Choose the rule to keep.', 'onehop-redirect-checker' ), 400 );
		}

		if ( 'choose' === $fix['action'] ) {
			if ( ! in_array( $mode, [ 'retarget', 'disable' ], true ) ) {
				throw new \RuntimeException( __( 'Choose what to do with the rule.', 'onehop-redirect-checker' ), 400 );
			}
			if ( 'retarget' === $mode ) {
				// Every URL on the issue's path: pointing back to one of them would loop (or stay broken).
				$path = [ (string) $fix['rules'][0]['from'] ];
				foreach ( (array) ( $issue['hops'] ?? [] ) as $hop ) {
					$path[] = (string) ( $hop['from'] ?? '' );
					$path[] = (string) ( $hop['to'] ?? '' );
				}
				$to = self::chosen_target( $to, $path );
			}
		}

		if ( ! empty( $issue['fixed'] ) ) {
			throw new \RuntimeException( __( 'This fix was already applied.', 'onehop-redirect-checker' ), 409 );
		}

		$sources = Registry::all();
		$targets = [];

		// Check everything first, so a stale scan changes nothing.
		foreach ( $fix['rules'] as $ref ) {
			$source = $sources[ $ref['source'] ?? '' ] ?? null;
			if ( ! $source instanceof Writable || ! $source->is_available() ) {
				throw new \RuntimeException( __( 'The plugin that owns this rule is not active.', 'onehop-redirect-checker' ), 409 );
			}

			$current = $source->find( (string) $ref['id'] );
			if ( ! $current || $current->from !== $ref['from'] || $current->to !== $ref['to'] ) {
				throw new \RuntimeException( __( 'The rule changed since the last scan. Run a new scan first.', 'onehop-redirect-checker' ), 409 );
			}

			$targets[] = [ $source, $current ];
		}

		// Rules the fix relies on without changing them (the later hops of a chain, the duplicate
		// that stays) must still be as scanned, where their plugin lets us read one rule back.
		foreach ( (array) ( $fix['requires'] ?? [] ) as $ref ) {
			$source = $sources[ $ref['source'] ?? '' ] ?? null;
			if ( ! $source instanceof Writable || ! $source->is_available() ) {
				continue;
			}
			$current = $source->find( (string) $ref['id'] );
			if ( ! $current || $current->from !== $ref['from'] || $current->to !== $ref['to'] ) {
				throw new \RuntimeException( __( 'A rule this fix depends on changed since the last scan. Run a new scan first.', 'onehop-redirect-checker' ), 409 );
			}
		}

		// Break a loop: the kept URL's rule goes off, every other rule points straight to that URL.
		$keep_to = 'break' === $fix['action'] ? trim( (string) $fix['rules'][ $keep ]['from'] ) : '';

		// What to write per rule. Retargets first: if one fails they can be put back, which a
		// switched-off (or removed) rule can't, so those come last.
		$ops = [];
		foreach ( $targets as $index => [ $source, $rule ] ) {
			switch ( $fix['action'] ) {
				case 'break':
					$action = $index === $keep ? 'disable' : 'retarget';
					$target = $keep_to;
					break;
				case 'keep':
					// The rule that stays is left as it is; it was checked above like the others.
					if ( $index === $keep ) {
						continue 2;
					}
					$action = 'disable';
					$target = '';
					break;
				case 'choose':
					$action = $mode;
					$target = $to;
					break;
				default:
					$action = $fix['action'];
					$target = (string) ( $fix['to'] ?? '' );
			}

			// Already points there (the rule that closed the loop onto the kept URL): nothing to write.
			if ( 'retarget' === $action && $rule->to === $target ) {
				continue;
			}
			$ops[] = [ $source, $rule, $action, $target ];
		}
		usort( $ops, static fn( $a, $b ) => ( 'disable' === $a[2] ) <=> ( 'disable' === $b[2] ) );

		$done = [];
		try {
			foreach ( $ops as [ $source, $rule, $action, $target ] ) {
				$before = $rule->to_array();

				if ( 'retarget' === $action ) {
					if ( ! Url_Normalizer::is_safe_target( $target ) || ! $source->retarget( $rule->id, $target ) ) {
						throw new \RuntimeException( __( 'The rule could not be updated. Nothing was changed.', 'onehop-redirect-checker' ), 500 );
					}
					$done[] = [ $source, $rule, 'retargeted', $before, array_merge( $before, [ 'to' => $target ] ) ];
					continue;
				}

				$result = $source->disable( $rule->id );
				if ( '' === $result ) {
					throw new \RuntimeException( __( 'The rule could not be switched off.', 'onehop-redirect-checker' ), 500 );
				}
				$done[] = [ $source, $rule, $result, $before, [] ];
			}
		} catch ( \RuntimeException $error ) {
			self::roll_back( $issue_id, $done );
			throw $error;
		}
		// phpcs:enable

		$changes = [];
		foreach ( $done as [ , $rule, $result, $before, $after ] ) {
			Log_Repository::log_fix( $issue_id, $result, $rule->source, $rule->id, $before, $after );
			$changes[] = [
				'source' => $rule->source,
				'id'     => $rule->id,
				'from'   => $rule->from,
				'result' => $result,
			];
		}

		$user  = wp_get_current_user();
		$fixed = [
			'action'  => 'choose' === $fix['action'] ? $mode : (string) $fix['action'],
			'changes' => $changes,
			'by'      => $user->display_name,
			'at'      => gmdate( 'c' ),
		];
		Log_Repository::mark_fixed( $issue_id, $fixed );

		// Pointing a chain's later rules to the end also shortened the chains that start at them:
		// those issues are fixed too (and their own fix would now be refused as out of date).
		if ( 'retarget' === $fix['action'] ) {
			self::close_same_rule( (int) $issue['scan_id'], $issue_id, Analyzer::TYPE_CHAIN, $changes, $fixed );
		}

		// Several URLs can end on the same rule that points at a missing page: one fix of that rule
		// fixes them all (and their own fix would now be refused as out of date).
		if ( 'choose' === $fix['action'] && Analyzer::TYPE_BROKEN === ( $issue['type'] ?? '' ) ) {
			self::close_same_rule( (int) $issue['scan_id'], $issue_id, Analyzer::TYPE_BROKEN, $changes, $fixed );
		}

		Presence::changed( 'fix' );

		return $fixed;
	}

	/**
	 * Put back the retargets of a fix that failed partway, so it can be applied again after the
	 * cause is solved. A rule that was switched off can't be switched back on from here: that
	 * change stays, and is logged.
	 *
	 * @param int     $issue_id Issue ID.
	 * @param array[] $done     Writes so far: [ source, rule, result, before, after ].
	 *
	 * @return void
	 */
	private static function roll_back( int $issue_id, array $done ): void {
		foreach ( array_reverse( $done ) as [ $source, $rule, $result, $before, $after ] ) {
			if ( 'retargeted' === $result && $source->retarget( $rule->id, (string) $before['to'] ) ) {
				continue;
			}
			Log_Repository::log_fix( $issue_id, $result, $rule->source, $rule->id, $before, $after );
		}
	}

	/**
	 * The URL a person typed for a fix by choice, made safe: trimmed, a path or a URL on this site
	 * (no other host, no `//host` or `/\\host`), and none of the URLs on the issue's redirect path:
	 * the rule's own source would loop at once, an earlier URL would close a loop, and the old end
	 * is the page that was missing.
	 *
	 * @param string   $to   Typed URL.
	 * @param string[] $path The rule's source and every URL on the issue's path.
	 *
	 * @return string Path or URL as it will be stored.
	 *
	 * @throws \RuntimeException When the URL can't be used.
	 */
	private static function chosen_target( string $to, array $path ): string {
		// phpcs:disable WordPress.Security.EscapeOutput.ExceptionNotEscaped -- Shown as text (JSON/React).
		$to = trim( (string) preg_replace( '/[\t\r\n]+/', '', $to ) );
		if ( '' === $to ) {
			throw new \RuntimeException( __( 'Enter the URL the rule should point to.', 'onehop-redirect-checker' ), 400 );
		}

		$normalizer = new Url_Normalizer();
		$key        = $normalizer->key( $to );
		if ( ! Url_Normalizer::is_safe_target( $to ) || Url_Normalizer::is_external_key( $key ) || ! str_starts_with( $key, '/' ) || str_starts_with( $key, '//' ) ) {
			throw new \RuntimeException( __( 'Enter a path such as /contact/, or a full URL on this site.', 'onehop-redirect-checker' ), 400 );
		}

		foreach ( array_filter( $path ) as $url ) {
			if ( Url_Normalizer::fold( $key ) === Url_Normalizer::fold( $normalizer->key( $url ) ) ) {
				throw new \RuntimeException( __( 'This URL is already on the redirect path, so it would loop or stay broken. Choose a page that loads.', 'onehop-redirect-checker' ), 400 );
			}
		}
		// phpcs:enable

		return $to;
	}

	/**
	 * Mark the open issues of a type in the scan whose fix changes a rule this fix changed.
	 *
	 * @param int     $scan_id  Scan ID.
	 * @param int     $issue_id The issue that was fixed.
	 * @param string  $type     Issue type.
	 * @param array[] $changes  Changes made: source, id, from, result.
	 * @param array   $fixed    What was done, as stored on the fixed issue.
	 *
	 * @return void
	 */
	private static function close_same_rule( int $scan_id, int $issue_id, string $type, array $changes, array $fixed ): void {
		$changed = [];
		foreach ( $changes as $change ) {
			$changed[ $change['source'] . ':' . $change['id'] ] = $change;
		}

		foreach ( Log_Repository::open_issues( $scan_id, $type ) as $other ) {
			$rule = $other['fix']['rules'][0] ?? null;
			$key  = $rule ? $rule['source'] . ':' . $rule['id'] : '';
			if ( (int) $other['id'] !== $issue_id && isset( $changed[ $key ] ) ) {
				Log_Repository::mark_fixed( (int) $other['id'], array_merge( $fixed, [ 'changes' => [ $changed[ $key ] ] ] ) );
			}
		}
	}
}
