<?php
/**
 * The SEO Framework: the 301 redirect set on a post.
 *
 * @package Onehop\RedirectChecker
 */

namespace Onehop\RedirectChecker\Includes\Sources;

defined( 'ABSPATH' ) || exit;

/**
 * Post meta `redirect` (target URL); The SEO Framework redirects with a 301. Only read while the
 * plugin is active: `redirect` is a generic meta key that other plugins may use, so it is never
 * treated as leftover data, nor deleted.
 */
final class Seo_Framework implements Source, Writable {

	use Reads_Storage;
	use Per_Post_Redirects;

	/**
	 * {@inheritDoc}
	 */
	public function slug(): string {
		return 'the-seo-framework';
	}

	/**
	 * {@inheritDoc}
	 */
	public function label(): string {
		return 'The SEO Framework';
	}

	/**
	 * {@inheritDoc}
	 */
	public function is_available(): bool {
		return defined( 'THE_SEO_FRAMEWORK_VERSION' );
	}

	/**
	 * {@inheritDoc}
	 */
	public function has_storage(): bool {
		return $this->is_available() && $this->has_rows();
	}

	/**
	 * Rows of redirecting posts.
	 *
	 * @param int      $offset  Offset.
	 * @param int      $limit   Page size.
	 * @param int|null $post_id Only this post.
	 *
	 * @return object[]
	 */
	protected function redirect_rows( int $offset, int $limit, ?int $post_id = null ): array {
		global $wpdb;

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQL.NotPrepared -- Prepared in query().
		return (array) $wpdb->get_results( $this->query( 'p.ID, m.meta_value AS `to`, 301 AS code', 'ORDER BY p.ID LIMIT %d OFFSET %d', [ $limit, $offset ], $post_id ) );
	}

	/**
	 * {@inheritDoc}
	 */
	public function count(): int {
		global $wpdb;

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQL.NotPrepared -- Prepared in query().
		return (int) $wpdb->get_var( $this->query( 'COUNT(*)' ) );
	}

	/**
	 * Whether at least one redirecting post exists, without counting them all.
	 *
	 * @return bool
	 */
	protected function has_rows(): bool {
		global $wpdb;

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery, WordPress.DB.PreparedSQL.NotPrepared -- Prepared in query().
		return (bool) $wpdb->get_var( $this->query( '1', 'LIMIT 1' ) );
	}

	/**
	 * Prepared query over the redirecting posts; rows, count and existence share the same joins.
	 *
	 * @param string   $select    Fixed SELECT list (never user input).
	 * @param string   $tail      Fixed ORDER/LIMIT clause with placeholders.
	 * @param array    $tail_args Values for the tail placeholders.
	 * @param int|null $post_id   Only this post.
	 *
	 * @return string
	 */
	private function query( string $select, string $tail = '', array $tail_args = [], ?int $post_id = null ): string {
		global $wpdb;

		// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.ReplacementsWrongNumber -- $select and $tail are fixed strings from this class; the values are passed as one array.
		$sql = $wpdb->prepare(
			"SELECT {$select} FROM %i p
				INNER JOIN %i m ON m.post_id = p.ID AND m.meta_key = 'redirect' AND m.meta_value <> ''
				WHERE p.post_status = 'publish' AND ( %d = 0 OR p.ID = %d ) {$tail}",
			array_merge(
				[
					$wpdb->posts,
					$wpdb->postmeta,
					(int) $post_id,
					(int) $post_id,
				],
				$tail_args
			)
		);
		// phpcs:enable

		return $sql;
	}

	/**
	 * {@inheritDoc}
	 */
	public function skipped(): int {
		return 0;
	}

	/**
	 * {@inheritDoc}
	 *
	 * @param string $id Post ID.
	 * @param string $to New target.
	 */
	public function retarget( string $id, string $to ): bool {
		// Only a post that already has a redirect set.
		if ( '' === (string) get_post_meta( absint( $id ), 'redirect', true ) ) {
			return false;
		}

		return false !== update_post_meta( absint( $id ), 'redirect', $to );
	}

	/**
	 * {@inheritDoc}
	 *
	 * The SEO Framework has no "off" state: the redirect field is cleared.
	 *
	 * @param string $id Post ID.
	 */
	public function disable( string $id ): string {
		return delete_post_meta( absint( $id ), 'redirect' ) ? 'removed' : '';
	}

	/**
	 * {@inheritDoc}
	 */
	public function plugin_active(): bool {
		return defined( 'THE_SEO_FRAMEWORK_VERSION' );
	}
}
