/** A number as typed, with a comma or a point, or NaN. */
export const parseDecimal = (s: string): number => (/^\d{1,5}([.,]\d{1,2})?$/.test(s.trim()) ? Number(s.trim().replace(',', '.')) : NaN)
