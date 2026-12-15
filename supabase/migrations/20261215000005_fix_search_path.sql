-- Supabase linter 0011: pin search_path on the remaining helper functions
alter function private.mask_address(text) set search_path = '';
alter function private.touch() set search_path = '';
alter function private.parcel_from_intake() set search_path = '';
