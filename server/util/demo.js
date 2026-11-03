'use strict';
// Reserved, non-routable identity for the public read-only preview.
// Other seed accounts may also be marked is_demo, but are not this identity.
const PUBLIC_DEMO_EMAIL = 'demo@professor-ui.invalid';
const isPublicDemo = (user) => !!(user && user.is_demo && user.email === PUBLIC_DEMO_EMAIL);
module.exports = { PUBLIC_DEMO_EMAIL, isPublicDemo };
