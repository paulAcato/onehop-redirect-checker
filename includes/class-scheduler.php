<?php
/**
 * Scheduled scans: on chosen weekdays at chosen hours, in the site's timezone.
 *
 * @package Onehop\RedirectChecker
 */

namespace Onehop\RedirectChecker\Includes;

defined( 'ABSPATH' ) || exit;

/**
 * One single cron event at a time: after each run, the next matching slot is scheduled. Settings
 * changes reschedule it (update_option hook, not the sanitize callback). The callback is reachable
 * only through its cron hook and does not depend on the current user.
 */
final class Scheduler extends Singleton {

	/**
	 * Cron hook.
	 */
	const HOOK = 'onehop_redirect_checker_scheduled_scan';

	/**
	 * One-off scan right after activation, so the dashboard and widget have data from the start.
	 */
	const ACTIVATION_HOOK = 'onehop_redirect_checker_activation_scan';

	/**
	 * Register hooks.
	 *
	 * @return void
	 */
	protected function init(): void {
		add_action( self::HOOK, [ self::class, 'run' ] );
		add_action( self::ACTIVATION_HOOK, [ self::class, 'run_activation_scan' ] );
		add_action( 'init', [ self::class, 'ensure' ] );
		add_action( 'add_option_' . Settings::OPTION, [ self::class, 'reschedule' ] );
		add_action( 'update_option_' . Settings::OPTION, [ self::class, 'reschedule' ] );
	}

	/**
	 * Scheduled event exists exactly when scheduling is on (cheap: the cron array is autoloaded).
	 *
	 * Only in the admin and during cron: the settings option is not autoloaded, so reading it on
	 * front-end requests would add a query to every page view.
	 *
	 * @return void
	 */
	public static function ensure(): void {
		if ( ! is_admin() && ! wp_doing_cron() ) {
			return;
		}

		if ( ! Installer::is_installed() ) {
			return;
		}

		$enabled   = Settings::schedule()['enabled'];
		$scheduled = wp_next_scheduled( self::HOOK );

		if ( $enabled && ! $scheduled ) {
			self::reschedule();
		} elseif ( ! $enabled && $scheduled ) {
			wp_clear_scheduled_hook( self::HOOK );
		}
	}

	/**
	 * Replace the pending event with the next matching slot (or none).
	 *
	 * @return void
	 */
	public static function reschedule(): void {
		wp_clear_scheduled_hook( self::HOOK );

		$next = self::next_run( Settings::schedule() );
		if ( null !== $next ) {
			wp_schedule_single_event( $next, self::HOOK );
		}
	}

	/**
	 * Cron callback: scan, then schedule the next slot whatever happened.
	 *
	 * @return void
	 */
	public static function run(): void {
		try {
			Scanner::run( 'cron' );
		} catch ( \RuntimeException $error ) {
			// A running manual scan (409) or a failure is recorded on the scan row itself; skip this slot.
			unset( $error );
		} finally {
			self::reschedule();
		}
	}

	/**
	 * Queue the activation scan on the current site. In the background (WP-Cron, on the next
	 * request) rather than in the activation request itself, which a large site could time out.
	 * With WP-Cron switched off (DISABLE_WP_CRON) the event may wait for a real cron job that is
	 * not there, so a single-site activation scans right away instead (the scan has its own time
	 * budget). A network activation still queues one per site: scanning them all in one request
	 * could time out, and each site's dashboard starts its pending scan when opened.
	 *
	 * @param bool $inline Whether this activation may scan in the current request.
	 *
	 * @return void
	 */
	public static function queue_activation_scan( bool $inline = true ): void {
		if ( $inline && defined( 'DISABLE_WP_CRON' ) && DISABLE_WP_CRON ) {
			self::run_activation_scan();
			return;
		}

		if ( ! wp_next_scheduled( self::ACTIVATION_HOOK ) ) {
			wp_schedule_single_event( time(), self::ACTIVATION_HOOK );
		}
	}

	/**
	 * Whether the activation scan is still waiting for WP-Cron (which a quiet site, a failing
	 * loopback or DISABLE_WP_CRON can hold up for a long time).
	 *
	 * @return bool
	 */
	public static function activation_pending(): bool {
		return (bool) wp_next_scheduled( self::ACTIVATION_HOOK );
	}

	/**
	 * Cron callback for the activation scan.
	 *
	 * @return void
	 */
	public static function run_activation_scan(): void {
		try {
			Scanner::run( 'activation' );
		} catch ( \RuntimeException $error ) {
			// Another scan is running (its result serves just as well), or the failure is on the scan row.
			unset( $error );
		}
	}

	/**
	 * Next timestamp, strictly after $after, that matches the schedule in site time:
	 * daily (any day), weekly (selected weekdays) or monthly (day of month; 0 = last day).
	 *
	 * @param array<string, mixed> $schedule Schedule (Settings::sanitize_schedule()).
	 * @param int|null             $after    Unix time (default: now).
	 *
	 * @return int|null
	 */
	public static function next_run( array $schedule, ?int $after = null ): ?int {
		$frequency = (string) ( $schedule['frequency'] ?? 'weekly' );
		$hours     = (array) ( $schedule['hours'] ?? [] );
		$days      = (array) ( $schedule['days'] ?? [] );

		if ( empty( $schedule['enabled'] ) || ! $hours || ( 'weekly' === $frequency && ! $days ) ) {
			return null;
		}

		$slot = ( new \DateTimeImmutable( '@' . ( $after ?? time() ) ) )->setTimezone( wp_timezone() );
		$slot = $slot->setTime( (int) $slot->format( 'G' ), 0 )->modify( '+1 hour' );

		// Up to two months of hours to try (a monthly schedule's next slot is at most ~31 days away).
		for ( $i = 0; $i < 62 * 24; $i++ ) {
			if ( in_array( (int) $slot->format( 'G' ), $hours, true ) && self::day_matches( $slot, $frequency, $days, (int) ( $schedule['month_day'] ?? 1 ) ) ) {
				return $slot->getTimestamp();
			}
			$slot = $slot->modify( '+1 hour' );
		}

		return null;
	}

	/**
	 * Whether a site-time moment falls on a scheduled day.
	 *
	 * @param \DateTimeImmutable $moment    Moment in site time.
	 * @param string             $frequency daily|weekly|monthly.
	 * @param int[]              $days      Weekdays (weekly).
	 * @param int                $month_day Day of the month, 0 = last (monthly).
	 *
	 * @return bool
	 */
	private static function day_matches( \DateTimeImmutable $moment, string $frequency, array $days, int $month_day ): bool {
		return match ( $frequency ) {
			'daily'   => true,
			'monthly' => (int) $moment->format( 'j' ) === ( 0 === $month_day ? (int) $moment->format( 't' ) : $month_day ),
			default   => in_array( (int) $moment->format( 'w' ), $days, true ),
		};
	}
}
