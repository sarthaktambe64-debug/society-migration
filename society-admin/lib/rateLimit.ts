/**
 * @fileoverview Rate limiting middleware for Next.js API routes.
 * Implements a sliding window rate limiter using LRU cache.
 * 
 * OWASP: Protects against brute-force attacks and DoS by limiting
 * the number of requests a client can make in a given time window.
 */

import { LRUCache } from 'lru-cache';
import type { NextApiRequest, NextApiResponse } from 'next';

/**
 * Rate limiter options.
 * - `interval`: Time window in milliseconds (default: 60 seconds).
 * - `uniqueTokenPerInterval`: Max number of unique tokens (IPs/users) to track.
 * - `limit`: Max requests allowed per interval per token.
 */
type RateLimitOptions = {
    interval?: number;
    uniqueTokenPerInterval?: number;
    limit?: number;
};

/**
 * Creates a rate limiter instance.
 * @param options - Configuration for the rate limiter.
 * @returns An object with a `check` method to verify rate limits.
 */
export function createRateLimiter(options?: RateLimitOptions) {
    const tokenCache = new LRUCache<string, number[]>({
        max: options?.uniqueTokenPerInterval || 500,
        ttl: options?.interval || 60000, // 60 seconds default
    });

    return {
        /**
         * Checks if the given token has exceeded the rate limit.
         * @param limit - Max requests allowed.
         * @param token - The unique identifier (IP, user ID).
         * @returns An object indicating success or remaining limit.
         * @throws Error if rate limit is exceeded.
         */
        check: (limit: number, token: string): { success: boolean; remaining: number } => {
            const now = Date.now();
            const interval = options?.interval || 60000;
            const windowStart = now - interval;

            // Get existing timestamps for this token
            const tokenTimestamps = tokenCache.get(token) || [];

            // Filter to only include timestamps within the current window
            const recentTimestamps = tokenTimestamps.filter((ts) => ts > windowStart);

            // Check if limit is exceeded
            if (recentTimestamps.length >= limit) {
                return { success: false, remaining: 0 };
            }

            // Add current timestamp and update cache
            recentTimestamps.push(now);
            tokenCache.set(token, recentTimestamps);

            return { success: true, remaining: limit - recentTimestamps.length };
        },
    };
}

// Default rate limiter instance for general use
// 100 requests per minute per IP - adjust as needed
export const defaultRateLimiter = createRateLimiter({
    interval: 60000, // 1 minute
    uniqueTokenPerInterval: 500,
    limit: 100,
});

// Stricter rate limiter for sensitive endpoints (login, signup)
// 5 requests per minute per IP
export const authRateLimiter = createRateLimiter({
    interval: 60000, // 1 minute
    uniqueTokenPerInterval: 500,
    limit: 5,
});

/**
 * Extracts the client IP address from a Next.js API request.
 * Checks x-forwarded-for header first (for proxies/load balancers),
 * then falls back to remoteAddress.
 */
export function getClientIp(req: NextApiRequest): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
        return forwarded.split(',')[0].trim();
    }
    if (Array.isArray(forwarded)) {
        return forwarded[0];
    }
    return req.socket?.remoteAddress || 'unknown';
}

/**
 * Higher-order function to wrap an API handler with rate limiting.
 * Returns 429 Too Many Requests if the limit is exceeded.
 * 
 * @param handler - The original API route handler.
 * @param rateLimiter - Optional custom rate limiter. Defaults to `defaultRateLimiter`.
 * @param limit - Optional custom limit. Defaults to 100.
 */
export function withRateLimit(
    handler: (req: NextApiRequest, res: NextApiResponse) => Promise<void> | void,
    rateLimiter = defaultRateLimiter,
    limit = 100
): (req: NextApiRequest, res: NextApiResponse) => Promise<void> {
    return async (req: NextApiRequest, res: NextApiResponse) => {
        const ip = getClientIp(req);

        const { success, remaining } = rateLimiter.check(limit, ip);

        // Set rate limit headers (OWASP best practice for transparency)
        res.setHeader('X-RateLimit-Limit', limit.toString());
        res.setHeader('X-RateLimit-Remaining', remaining.toString());

        if (!success) {
            // OWASP: Provide a clear, non-verbose error response
            res.status(429).json({
                error: 'Too Many Requests',
                message: 'You have exceeded the rate limit. Please try again later.',
                retryAfter: 60, // seconds
            });
            return;
        }

        return handler(req, res);
    };
}
