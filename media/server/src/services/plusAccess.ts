import type { FastifyRequest } from 'fastify';
import { requireAdmin } from '../auth.js';
import { badRequest, forbidden } from '../util/misc.js';
export function adult(r: FastifyRequest) {
  if (!r.user || r.user.isKid) throw forbidden('Krever voksenprofil');
}
export const admin = {
  preHandler: async (r: FastifyRequest) => {
    adult(r);
    requireAdmin(r);
  },
};
export function clean(v: unknown, max: number) {
  if (typeof v !== 'string' || !v.trim() || v.length > max || /[\x00-\x08\x0b-\x1f]/.test(v))
    throw badRequest('Ugyldig tekst');
  return v.trim();
}
