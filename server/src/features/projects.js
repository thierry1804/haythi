/**
 * Fonctionnalité back-office : Projets.
 * `schema` : SQL exécuté à l'ouverture de la base (CREATE TABLE IF NOT EXISTS uniquement).
 * `register` : routes admin, appelé après l'authentification et le contrôle CSRF
 * (router monté sur /api/admin). `ctx` : { clientIp, mediaDir, tooMany }.
 */
export const schema = "";

/** @param {import('express').Router} _router @param {{ clientIp: Function, mediaDir?: string, tooMany: object }} _ctx */
export function register(_router, _ctx) {}
