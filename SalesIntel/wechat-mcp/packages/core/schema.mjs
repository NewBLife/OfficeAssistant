import {z} from 'zod';
export const id=z.string().trim().min(1).max(256);
export const date=z.string().date();
export const count=z.number().int().nonnegative().safe();
export const article={theme:z.enum(['bamboo','journal','tech']).optional(),title:z.string().trim().min(1).max(64),markdown:z.string().trim().min(1).max(50000),
    digest:z.string().max(120).optional(),author:z.string().max(16).optional()};
export const paging={offset:count.default(0),limit:z.number().int().min(1).max(20).default(10)};
