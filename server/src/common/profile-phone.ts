import { z } from 'zod';

export const profilePhone = z
  .string()
  .trim()
  .max(30)
  .transform((v) => v.replace(/[\s()-]/g, ''))
  .refine((v) => !v || /^\+?\d{7,15}$/.test(v), 'Введите номер в формате +375 29 123-45-67');
