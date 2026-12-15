-- Stage 14 (v2): a result can be withheld (exam terminated for suspected malpractice, pending the UFM committee).
alter type public.result_status add value if not exists 'withheld';
