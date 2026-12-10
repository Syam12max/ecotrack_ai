export const ROLES = Object.freeze({
  SUPER_ADMIN: "super_admin",
  FOREST_OFFICER: "forest_officer",
  FIELD_STAFF: "field_staff",
  PUBLIC_USER: "public_user"
});

export const PRIMARY_ROLES = Object.freeze(Object.values(ROLES));

export const LEGACY_ROLES = Object.freeze({
  ADMIN: "admin",
  ANALYST: "analyst",
  VIEWER: "viewer"
});

const freezeRoutes = routes => Object.freeze(routes);

const allRoutes = freezeRoutes([
  "/dashboard",
  "/forests",
  "/gis-map",
  "/ai-analysis",
  "/incidents",
  "/predictions",
  "/analytics",
  "/reports",
  "/ai-history",
  "/users",
  "/settings",
  "/notifications",
  "/field-operations",
  "/legal",
  "/admin",
  "/audit-logs"
]);

const legacyCommonRoutes = freezeRoutes([
  "/dashboard",
  "/forests",
  "/gis-map",
  "/ai-analysis",
  "/incidents",
  "/predictions",
  "/analytics",
  "/reports",
  "/ai-history",
  "/settings",
  "/notifications"
]);

export const PRIMARY_ROLE_ROUTES = Object.freeze({
  [ROLES.SUPER_ADMIN]: allRoutes,
  [ROLES.FOREST_OFFICER]: freezeRoutes([
    "/dashboard",
    "/forests",
    "/gis-map",
    "/ai-analysis",
    "/incidents",
    "/predictions",
    "/analytics",
    "/reports",
    "/ai-history",
    "/settings",
    "/notifications",
    "/field-operations",
    "/legal"
  ]),
  [ROLES.FIELD_STAFF]: freezeRoutes([
    "/dashboard",
    "/notifications",
    "/field-operations"
  ]),
  [ROLES.PUBLIC_USER]: freezeRoutes([
    "/dashboard",
    "/notifications",
    "/complaints/new"
  ])
});

export const LEGACY_ROLE_ROUTES = Object.freeze({
  [LEGACY_ROLES.ADMIN]: allRoutes,
  [LEGACY_ROLES.ANALYST]: freezeRoutes([
    ...legacyCommonRoutes,
    "/field-operations",
    "/legal"
  ]),
  [LEGACY_ROLES.VIEWER]: legacyCommonRoutes
});

const routeRoles = {};
Object.entries({
  ...PRIMARY_ROLE_ROUTES,
  ...LEGACY_ROLE_ROUTES
}).forEach(([role, routes]) => {
  routes.forEach(path => {
    routeRoles[path] = [...(routeRoles[path] || []), role];
  });
});
Object.values(routeRoles).forEach(Object.freeze);

export const ROUTE_ROLES = Object.freeze(routeRoles);

export function hasAuthorizedRole(role, allowedRoles) {
  return typeof role === "string" &&
    Array.isArray(allowedRoles) &&
    allowedRoles.includes(role);
}

export function canAccessRoute(role, path) {
  return hasAuthorizedRole(role, ROUTE_ROLES[path]);
}
