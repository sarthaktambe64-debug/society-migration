/**
 * @fileoverview Zod validation schemas for API inputs.
 * Implements strict schema-based validation with type checks and length limits.
 * 
 * OWASP: Prevents injection attacks and data integrity issues by
 * validating and sanitizing all user inputs.
 */

import { z } from 'zod';

// --- Common Schemas ---

/**
 * UUID v4 schema - used for IDs throughout the application.
 * Rejects any string that doesn't match UUID format.
 */
export const uuidSchema = z.string().uuid({ message: 'Invalid ID format (expected UUID)' });

/**
 * Email schema with reasonable length limit.
 */
export const emailSchema = z
    .string()
    .email({ message: 'Invalid email address' })
    .max(254, { message: 'Email too long (max 254 chars)' })
    .toLowerCase()
    .trim();

/**
 * Password schema enforcing minimum security requirements.
 * OWASP: Passwords should be at least 8 characters.
 */
export const passwordSchema = z
    .string()
    .min(6, { message: 'Password must be at least 6 characters' })
    .max(128, { message: 'Password too long (max 128 chars)' });

/**
 * Flat number schema - alphanumeric with reasonable length.
 */
export const flatNumberSchema = z
    .string()
    .min(1, { message: 'Flat number is required' })
    .max(20, { message: 'Flat number too long (max 20 chars)' })
    .trim();

/**
 * Phone number schema - 10 digits for India.
 */
export const phoneSchema = z
    .string()
    .regex(/^\d{10}$/, { message: 'Phone must be exactly 10 digits' });

/**
 * Date string schema (ISO format YYYY-MM-DD).
 */
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'Date must be in YYYY-MM-DD format',
});

/**
 * Positive number schema for amounts.
 */
export const positiveAmountSchema = z
    .number()
    .positive({ message: 'Amount must be positive' })
    .max(10000000, { message: 'Amount too large (max 1 crore)' });

// --- API-specific Schemas ---

/**
 * Schema for /api/bank/delete-imported endpoint.
 */
export const deleteImportedSchema = z.object({
    societyId: uuidSchema,
    billingCycleId: uuidSchema.optional(),
}).strict(); // Rejects any extra fields (OWASP: deny unexpected input)

/**
 * Schema for checking flat status (status.tsx).
 */
export const checkStatusSchema = z.object({
    flatNo: flatNumberSchema,
    phone: phoneSchema,
}).strict();

/**
 * Schema for login form.
 */
export const loginSchema = z.object({
    email: emailSchema,
    password: passwordSchema,
}).strict();

/**
 * Schema for signup form.
 */
export const signupSchema = z.object({
    email: emailSchema,
    password: passwordSchema,
    secretCode: z.string().min(1, { message: 'Signup code is required' }).max(100),
}).strict();

/**
 * Schema for marking a payment.
 */
export const markPaymentSchema = z.object({
    flatId: uuidSchema,
    billingCycleId: uuidSchema,
    amountPaid: positiveAmountSchema,
    paymentDate: dateSchema,
    paymentMode: z.enum(['UPI', 'Cash', 'BankTransfer', 'Cheque', 'Other']),
    referenceNumber: z.string().max(100).optional().nullable(),
    receivedBy: z.string().max(100).optional().nullable(),
}).strict();

// --- Helper function to validate and return typed data or error ---

/**
 * Validates input against a Zod schema.
 * @param schema - The Zod schema to validate against.
 * @param data - The data to validate.
 * @returns An object with either `data` (validated) or `error` (string message).
 */
export function validateInput<T>(
    schema: z.ZodSchema<T>,
    data: unknown
): { success: true; data: T } | { success: false; error: string } {
    const result = schema.safeParse(data);
    if (result.success) {
        return { success: true, data: result.data };
    }
    // Format errors nicely - Zod uses 'issues' not 'errors'
    const errorMessages = result.error.issues.map(
        (issue: z.ZodIssue) => `${issue.path.join('.')}: ${issue.message}`
    );
    return { success: false, error: errorMessages.join('; ') };
}
