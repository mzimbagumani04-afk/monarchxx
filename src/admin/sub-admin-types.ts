export type Credentials = { username: string; password: string };

export type SubAdminRow = { user_id: string; username: string; created_at: string };

export type SubAdminDetails = {
  user_id: string;
  first_name: string;
  surname: string;
  email: string;
  residence: string;
  id_number: string | null;
  phone: string;
  date_of_birth: string;
  country: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  role_position: string | null;
  notes: string | null;
  created_at: string;
};
