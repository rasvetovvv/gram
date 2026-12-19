import { request } from "./api";

export type OrganizationDraft = {
  name: string;
  glyph_type: "LETTER" | "EMOJI" | "SVG";
  glyph: string | null;
  glyph_svg: string | null;
  glyph_color: "AUTO" | "WHITE" | "BLACK";
  color_from: string;
  color_to: string;
};
export type OrganizationBadge = OrganizationDraft & { id: string };
export type OrganizationMember = {
  id: string; username: string; display_name: string; avatar_url: string | null;
  is_owner: boolean; is_creator: boolean; is_viewer: boolean;
};
export type OrganizationsOverview = {
  price_stars: number; owner_price_stars: number; owner_limit: number; member_limit: number;
  organizations: (OrganizationBadge & { members_count: number; owners_count: number; is_creator: boolean })[];
  membership: OrganizationBadge | null;
  role: "member" | "owner" | "creator" | null;
};
export type OrganizationCard = {
  organization: OrganizationBadge; owner: OrganizationMember | null; members_count: number;
};
const root = "/api/organizations";
const body = (method: string, value?: unknown): RequestInit => ({ method, ...(value === undefined ? {} : { body: JSON.stringify(value) }) });
export const organizationsApi = {
  overview: () => request<OrganizationsOverview>(root),
  profile: (username: string) => request<OrganizationBadge | null>(`/api/users/${encodeURIComponent(username)}/organization`),
  card: (id: string) => request<OrganizationCard>(`${root}/${encodeURIComponent(id)}/card`),
  members: (id: string) => request<OrganizationMember[]>(`${root}/${encodeURIComponent(id)}/members`),
  create: (draft: OrganizationDraft) => request<OrganizationBadge>(root, body("POST", draft)),
  update: (id: string, draft: OrganizationDraft) => request<OrganizationBadge>(`${root}/${id}`, body("PATCH", draft)),
  remove: (id: string) => request(`${root}/${id}`, body("DELETE")),
  leave: () => request(`${root}/membership`, body("DELETE")),
  addMember: (id: string, username: string) => request<OrganizationMember>(`${root}/${id}/members`, body("POST", { username: username.trim().replace(/^@/, "") })),
  removeMember: (id: string, user: string) => request(`${root}/${id}/members/${user}`, body("DELETE")),
  addOwner: (id: string, user_id: string) => request<OrganizationMember>(`${root}/${id}/owners`, body("POST", { user_id })),
  removeOwner: (id: string, user: string) => request(`${root}/${id}/owners/${user}`, body("DELETE"))
};
