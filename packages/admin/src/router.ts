import { h } from "vue";
import { createRouter, createWebHistory, type RouteRecordRaw } from "vue-router";
import NotFound from "@/shared/components/NotFound.vue";
import SelectContentPlaceholder from "@/shared/components/SelectContentPlaceholder.vue";
import { schema } from "@/shared/api";
import { i18n, text } from "@/shared/i18n";
import { CONTENT } from "@/shared/options";
import { editPath } from "@/modules/preview/edit-path";

// Each view is a chunk of its own, so the admin loads only the code of the page it opens.
const CollectionList = () => import("@/modules/documents/views/CollectionList.vue");
const DocEdit = () => import("@/modules/documents/views/DocEdit.vue");
const GlobalEdit = () => import("@/modules/documents/views/GlobalEdit.vue");
const Settings = () => import("@/modules/settings/views/Settings.vue");
const Media = () => import("@/modules/media/views/Media.vue");
const Preview = () => import("@/modules/preview/views/Preview.vue");
const Login = () => import("@/modules/auth/views/Login.vue");
const PasswordReset = () => import("@/modules/auth/views/PasswordReset.vue");
const SignUp = () => import("@/modules/auth/views/SignUp.vue");
const Invite = () => import("@/modules/auth/views/Invite.vue");
const Device = () => import("@/modules/auth/views/Device.vue");
const Consent = () => import("@/modules/auth/views/Consent.vue");
const Users = () => import("@/modules/users/views/Users.vue");
const UserEdit = () => import("@/modules/users/views/UserEdit.vue");
const InviteEdit = () => import("@/modules/users/views/InviteEdit.vue");
const NewUser = () => import("@/modules/users/views/NewUser.vue");
const Jobs = () => import("@/modules/jobs/views/Jobs.vue");
const ApiKeys = () => import("@/modules/api-keys/views/ApiKeys.vue");
const ApiKeyEdit = () => import("@/modules/api-keys/views/ApiKeyEdit.vue");
const NewApiKey = () => import("@/modules/api-keys/views/NewApiKey.vue");
const Backup = () => import("@/modules/backup/views/Backup.vue");
const Translations = () => import("@/modules/translations/views/Translations.vue");
const LocaleTranslations = () => import("@/modules/translations/views/LocaleTranslations.vue");
const ContentStructure = () => import("@/modules/translations/views/ContentStructure.vue");

const { t } = i18n.global;
const empty = { render: () => null };
const placeholder = { render: () => h(SelectContentPlaceholder) };

export function createAdminRouter(base: string) {
  const routes: RouteRecordRaw[] = [
    { path: "/login", component: Login, meta: { auth: true, guest: true } },
    { path: "/signup", component: SignUp, meta: { auth: true, guest: true } },
    { path: "/forgot-password", component: PasswordReset, meta: { auth: true } },
    { path: "/reset-password", component: PasswordReset, meta: { auth: true } },
    // Not `guest`: a signed-in user who opens an invite link still sees it.
    { path: "/invite", component: Invite, meta: { auth: true } },
    // `tenon login` opens it. It signs in first by itself, so it keeps the code across the sign-in.
    { path: "/device", component: Device, meta: { auth: true } },
    // An agent that signs in with OAuth opens it. It signs in first by itself, like the device page.
    { path: "/consent", component: Consent, meta: { auth: true } },
    {
      path: "/users",
      component: Users,
      meta: { admin: true, panes: true, breadcrumb: () => t("nav.users") },
      // The list stays mounted next to the open user.
      children: [
        { path: "new", component: NewUser },
        { path: "invites/:id", component: InviteEdit },
        { path: ":id", component: UserEdit },
      ],
    },
    {
      path: "/api-keys",
      component: ApiKeys,
      meta: { admin: true, panes: true, breadcrumb: () => t("nav.apiKeys") },
      children: [
        { path: "new", component: NewApiKey },
        { path: ":id", component: ApiKeyEdit },
      ],
    },
    {
      path: "/backup",
      component: Backup,
      meta: { admin: true, breadcrumb: () => t("nav.backup") },
    },
    // Not `admin`: a task with an `access` rule MAY show the page to editors.
    {
      path: "/jobs",
      component: Jobs,
      meta: { breadcrumb: () => t("nav.jobs") },
    },
    { path: "/", redirect: CONTENT },
    {
      path: CONTENT,
      component: placeholder,
      meta: { breadcrumb: () => t("nav.content"), root: true, panes: true },
    },
    {
      path: `${CONTENT}/settings`,
      component: Settings,
      meta: { breadcrumb: () => t("nav.settings"), panes: true },
      children: [{ path: "globals/:name", component: GlobalEdit }],
    },
    {
      path: `${CONTENT}/translations`,
      component: Translations,
      meta: { breadcrumb: () => t("nav.translations"), panes: true },
      // `structure` MUST come before `:locale`.
      children: [
        { path: "structure", component: ContentStructure },
        { path: ":locale", component: LocaleTranslations },
      ],
    },
    {
      path: `${CONTENT}/media`,
      component: Media,
      meta: {
        breadcrumb: (r) =>
          String(r.params.folder || (text(schema.value.admin?.media?.label) ?? t("nav.media")))
            .split("/")
            .at(-1)!,
        // The library has a toolbar of its own.
        pageHeader: () => schema.value.admin?.media?.pageHeader ?? false,
      },
      children: [{ path: ":folder(.*)", component: empty }],
    },
    {
      path: `${CONTENT}/media-file/:id`,
      redirect: (to) => ({
        path: `${CONTENT}/media`,
        query: { ...to.query, file: String(to.params.id) },
      }),
    },
    // The media library is written only through the media API, so its generic views redirect.
    { path: `${CONTENT}/collections/media`, redirect: `${CONTENT}/media` },
    {
      path: `${CONTENT}/collections/media/:id`,
      redirect: (to) => ({
        path: `${CONTENT}/media`,
        query: { ...to.query, file: String(to.params.id) },
      }),
    },
    {
      path: `${CONTENT}/collections/:name`,
      component: CollectionList,
      meta: { panes: true },
      // The list stays mounted next to the open document.
      children: [{ path: ":id", component: DocEdit }],
    },
    { path: `${CONTENT}/globals/:name`, component: GlobalEdit, meta: { panes: true } },
    // Child routes keep the preview mounted while the document changes. `Preview` reads their params itself.
    // A small screen has no room for the page next to the form, so it opens the form alone.
    {
      path: "/presentation",
      component: Preview,
      meta: { panes: true, menu: false },
      beforeEnter: (to) => (matchMedia("(width < 40rem)").matches ? editPath(to) : true),
      children: [
        { path: "collections/:name/:id", component: empty },
        { path: "globals/:name", component: empty },
      ],
    },
    // Last, so every real route wins.
    {
      path: "/:pathMatch(.*)*",
      component: NotFound,
      meta: { full: true },
    },
  ];
  return createRouter({
    history: createWebHistory(`${base}/`),
    routes: routes.map((route) => ({ ...route, name: route.name ?? `builtin:${route.path}` })),
  });
}
