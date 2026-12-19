-- 제출서류 목록(신고 가~카, 사용승인 가~마)에 맞춘 파일 종류.
-- src/domain/submissionDocs.ts 의 FILE_KINDS 와 같아야 합니다.
alter type public.file_kind add value if not exists 'power_of_attorney';
alter type public.file_kind add value if not exists 'review_book';
alter type public.file_kind add value if not exists 'parking_plan';
alter type public.file_kind add value if not exists 'owners_consent';
alter type public.file_kind add value if not exists 'privacy_consent';
alter type public.file_kind add value if not exists 'approval_form';
alter type public.file_kind add value if not exists 'fine_receipt';
alter type public.file_kind add value if not exists 'payment_pledge';
alter type public.file_kind add value if not exists 'parking_receipt';
alter type public.file_kind add value if not exists 'parking_card';
