export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      _migrations: {
        Row: {
          applied_at: string | null
          name: string
        }
        Insert: {
          applied_at?: string | null
          name: string
        }
        Update: {
          applied_at?: string | null
          name?: string
        }
        Relationships: []
      }
      academic_calendar: {
        Row: {
          batch_id: string | null
          created_at: string
          date: string
          end_date: string | null
          event_type: string
          id: string
          notify_before_days: number | null
          program_id: string | null
          title: string
        }
        Insert: {
          batch_id?: string | null
          created_at?: string
          date: string
          end_date?: string | null
          event_type: string
          id?: string
          notify_before_days?: number | null
          program_id?: string | null
          title: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          date?: string
          end_date?: string | null
          event_type?: string
          id?: string
          notify_before_days?: number | null
          program_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "academic_calendar_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "academic_calendar_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_logs: {
        Row: {
          action: string
          created_at: string
          device_fingerprint: string | null
          entity_id: string | null
          entity_type: string | null
          id: number
          ip: string | null
          meta: Json | null
          role: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          device_fingerprint?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: never
          ip?: string | null
          meta?: Json | null
          role?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          device_fingerprint?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: never
          ip?: string | null
          meta?: Json | null
          role?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      announcements: {
        Row: {
          batch_id: string | null
          body: string
          channels: Database["public"]["Enums"]["notification_channel"][]
          created_at: string
          created_by: string | null
          id: string
          program_id: string | null
          scheduled_at: string | null
          scope: Database["public"]["Enums"]["announcement_scope"]
          sent_at: string | null
          subject_id: string | null
          title: string
        }
        Insert: {
          batch_id?: string | null
          body: string
          channels?: Database["public"]["Enums"]["notification_channel"][]
          created_at?: string
          created_by?: string | null
          id?: string
          program_id?: string | null
          scheduled_at?: string | null
          scope?: Database["public"]["Enums"]["announcement_scope"]
          sent_at?: string | null
          subject_id?: string | null
          title: string
        }
        Update: {
          batch_id?: string | null
          body?: string
          channels?: Database["public"]["Enums"]["notification_channel"][]
          created_at?: string
          created_by?: string | null
          id?: string
          program_id?: string | null
          scheduled_at?: string | null
          scope?: Database["public"]["Enums"]["announcement_scope"]
          sent_at?: string | null
          subject_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys: {
        Row: {
          active: boolean
          created_at: string
          id: string
          key_hash: string
          last_used_at: string | null
          name: string
          prefix: string
          scopes: string[]
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          key_hash: string
          last_used_at?: string | null
          name: string
          prefix: string
          scopes?: string[]
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          key_hash?: string
          last_used_at?: string | null
          name?: string
          prefix?: string
          scopes?: string[]
        }
        Relationships: []
      }
      application_documents: {
        Row: {
          application_id: string
          created_at: string
          file_ref: string
          id: string
          remark: string | null
          type: string
          updated_at: string
          verification_status: string
          verifier_id: string | null
        }
        Insert: {
          application_id: string
          created_at?: string
          file_ref: string
          id?: string
          remark?: string | null
          type: string
          updated_at?: string
          verification_status?: string
          verifier_id?: string | null
        }
        Update: {
          application_id?: string
          created_at?: string
          file_ref?: string
          id?: string
          remark?: string | null
          type?: string
          updated_at?: string
          verification_status?: string
          verifier_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "application_documents_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_documents_verifier_id_fkey"
            columns: ["verifier_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_documents_verifier_id_fkey"
            columns: ["verifier_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      applications: {
        Row: {
          aadhaar_ref: string | null
          aadhaar_verified: boolean
          abc_id: string | null
          academic_history: Json
          applicant: Json
          batch_id: string | null
          consent_accepted_at: string | null
          created_at: string
          current_step: number
          documents: Json
          eligibility_check: Json | null
          email: string | null
          email_verified_at: string | null
          entrance_tests: Json
          id: string
          kyc: Json | null
          mobile: string | null
          mobile_verified_at: string | null
          privacy_version: string | null
          program_id: string
          remarks: Json
          status: Database["public"]["Enums"]["application_status"]
          submitted_at: string | null
          tracking_id: string
          updated_at: string
          user_id: string | null
          work_experience: Json
        }
        Insert: {
          aadhaar_ref?: string | null
          aadhaar_verified?: boolean
          abc_id?: string | null
          academic_history?: Json
          applicant?: Json
          batch_id?: string | null
          consent_accepted_at?: string | null
          created_at?: string
          current_step?: number
          documents?: Json
          eligibility_check?: Json | null
          email?: string | null
          email_verified_at?: string | null
          entrance_tests?: Json
          id?: string
          kyc?: Json | null
          mobile?: string | null
          mobile_verified_at?: string | null
          privacy_version?: string | null
          program_id: string
          remarks?: Json
          status?: Database["public"]["Enums"]["application_status"]
          submitted_at?: string | null
          tracking_id?: string
          updated_at?: string
          user_id?: string | null
          work_experience?: Json
        }
        Update: {
          aadhaar_ref?: string | null
          aadhaar_verified?: boolean
          abc_id?: string | null
          academic_history?: Json
          applicant?: Json
          batch_id?: string | null
          consent_accepted_at?: string | null
          created_at?: string
          current_step?: number
          documents?: Json
          eligibility_check?: Json | null
          email?: string | null
          email_verified_at?: string | null
          entrance_tests?: Json
          id?: string
          kyc?: Json | null
          mobile?: string | null
          mobile_verified_at?: string | null
          privacy_version?: string | null
          program_id?: string
          remarks?: Json
          status?: Database["public"]["Enums"]["application_status"]
          submitted_at?: string | null
          tracking_id?: string
          updated_at?: string
          user_id?: string | null
          work_experience?: Json
        }
        Relationships: [
          {
            foreignKeyName: "applications_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assignments: {
        Row: {
          chapter_id: string | null
          created_at: string
          created_by: string | null
          due_at: string | null
          group_assignment: boolean
          id: string
          instructions: string | null
          max_marks: number
          peer_review: boolean
          resubmission_rule: Json
          rubric: Json
          subject_id: string
          title: string
          turnitin_enabled: boolean
          updated_at: string
        }
        Insert: {
          chapter_id?: string | null
          created_at?: string
          created_by?: string | null
          due_at?: string | null
          group_assignment?: boolean
          id?: string
          instructions?: string | null
          max_marks?: number
          peer_review?: boolean
          resubmission_rule?: Json
          rubric?: Json
          subject_id: string
          title: string
          turnitin_enabled?: boolean
          updated_at?: string
        }
        Update: {
          chapter_id?: string | null
          created_at?: string
          created_by?: string | null
          due_at?: string | null
          group_assignment?: boolean
          id?: string
          instructions?: string | null
          max_marks?: number
          peer_review?: boolean
          resubmission_rule?: Json
          rubric?: Json
          subject_id?: string
          title?: string
          turnitin_enabled?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignments_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance: {
        Row: {
          created_at: string
          duration_minutes: number | null
          id: string
          joined_at: string | null
          left_at: string | null
          present: boolean
          session_id: string
          source: string
          student_id: string
        }
        Insert: {
          created_at?: string
          duration_minutes?: number | null
          id?: string
          joined_at?: string | null
          left_at?: string | null
          present?: boolean
          session_id: string
          source?: string
          student_id: string
        }
        Update: {
          created_at?: string
          duration_minutes?: number | null
          id?: string
          joined_at?: string | null
          left_at?: string | null
          present?: boolean
          session_id?: string
          source?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      badges: {
        Row: {
          awarded_at: string
          id: string
          key: string
          label: string
          student_id: string
        }
        Insert: {
          awarded_at?: string
          id?: string
          key: string
          label: string
          student_id: string
        }
        Update: {
          awarded_at?: string
          id?: string
          key?: string
          label?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "badges_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "badges_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_semesters: {
        Row: {
          batch_id: string
          created_at: string
          end_date: string
          exam_window_end: string | null
          exam_window_start: string | null
          id: string
          results_published_at: string | null
          semester_id: string
          start_date: string
        }
        Insert: {
          batch_id: string
          created_at?: string
          end_date: string
          exam_window_end?: string | null
          exam_window_start?: string | null
          id?: string
          results_published_at?: string | null
          semester_id: string
          start_date: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          end_date?: string
          exam_window_end?: string | null
          exam_window_start?: string | null
          id?: string
          results_published_at?: string | null
          semester_id?: string
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_semesters_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batch_semesters_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
        ]
      }
      batches: {
        Row: {
          created_at: string
          end_date: string | null
          id: string
          intake_label: string
          program_id: string
          start_date: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          end_date?: string | null
          id?: string
          intake_label: string
          program_id: string
          start_date: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          end_date?: string | null
          id?: string
          intake_label?: string
          program_id?: string
          start_date?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "batches_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      certificates: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          enrolment_id: string
          id: string
          issued_at: string
          issued_by: string | null
          meta: Json | null
          pdf_ref: string | null
          qr_token: string
          replaced_by: string | null
          revoked_at: string | null
          revoked_reason: string | null
          sha256: string | null
          status: string
          type: Database["public"]["Enums"]["certificate_type"]
          valid: boolean
          verification_url: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          enrolment_id: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          meta?: Json | null
          pdf_ref?: string | null
          qr_token?: string
          replaced_by?: string | null
          revoked_at?: string | null
          revoked_reason?: string | null
          sha256?: string | null
          status?: string
          type: Database["public"]["Enums"]["certificate_type"]
          valid?: boolean
          verification_url?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          enrolment_id?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          meta?: Json | null
          pdf_ref?: string | null
          qr_token?: string
          replaced_by?: string | null
          revoked_at?: string | null
          revoked_reason?: string | null
          sha256?: string | null
          status?: string
          type?: Database["public"]["Enums"]["certificate_type"]
          valid?: boolean
          verification_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "certificates_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_enrolment_id_fkey"
            columns: ["enrolment_id"]
            isOneToOne: false
            referencedRelation: "enrolments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificates_replaced_by_fkey"
            columns: ["replaced_by"]
            isOneToOne: false
            referencedRelation: "certificates"
            referencedColumns: ["id"]
          },
        ]
      }
      chapter_unlocks: {
        Row: {
          chapter_id: string
          created_at: string
          reason: string | null
          student_id: string
          unlocked_by: string | null
        }
        Insert: {
          chapter_id: string
          created_at?: string
          reason?: string | null
          student_id: string
          unlocked_by?: string | null
        }
        Update: {
          chapter_id?: string
          created_at?: string
          reason?: string | null
          student_id?: string
          unlocked_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chapter_unlocks_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chapter_unlocks_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chapter_unlocks_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chapter_unlocks_unlocked_by_fkey"
            columns: ["unlocked_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chapter_unlocks_unlocked_by_fkey"
            columns: ["unlocked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chapters: {
        Row: {
          created_at: string
          estimated_hours: number | null
          id: string
          module_id: string
          order: number
          prerequisite_chapter_id: string | null
          title: string
          unlock_rule: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          estimated_hours?: number | null
          id?: string
          module_id: string
          order?: number
          prerequisite_chapter_id?: string | null
          title: string
          unlock_rule?: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          estimated_hours?: number | null
          id?: string
          module_id?: string
          order?: number
          prerequisite_chapter_id?: string | null
          title?: string
          unlock_rule?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chapters_module_id_fkey"
            columns: ["module_id"]
            isOneToOne: false
            referencedRelation: "modules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chapters_prerequisite_chapter_id_fkey"
            columns: ["prerequisite_chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_reads: {
        Row: {
          read_at: string
          room: string
          user_id: string
        }
        Insert: {
          read_at?: string
          room: string
          user_id: string
        }
        Update: {
          read_at?: string
          room?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_reads_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          room: string
          sender_id: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          room: string
          sender_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          room?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      compliance_documents: {
        Row: {
          approved_by: string | null
          body_md: string | null
          checklist_section: string
          created_at: string
          effective_from: string | null
          file_ref: string | null
          id: string
          slug: string | null
          title: string
          updated_at: string
          version: string
        }
        Insert: {
          approved_by?: string | null
          body_md?: string | null
          checklist_section: string
          created_at?: string
          effective_from?: string | null
          file_ref?: string | null
          id?: string
          slug?: string | null
          title: string
          updated_at?: string
          version?: string
        }
        Update: {
          approved_by?: string | null
          body_md?: string | null
          checklist_section?: string
          created_at?: string
          effective_from?: string | null
          file_ref?: string | null
          id?: string
          slug?: string | null
          title?: string
          updated_at?: string
          version?: string
        }
        Relationships: []
      }
      content_feedback: {
        Row: {
          comment: string | null
          content_item_id: string
          created_at: string
          id: string
          rating: number | null
          reaction: string | null
          student_id: string
        }
        Insert: {
          comment?: string | null
          content_item_id: string
          created_at?: string
          id?: string
          rating?: number | null
          reaction?: string | null
          student_id: string
        }
        Update: {
          comment?: string | null
          content_item_id?: string
          created_at?: string
          id?: string
          rating?: number | null
          reaction?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_feedback_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_feedback_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_feedback_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      content_items: {
        Row: {
          subtitles_vtt: string | null
          transcript_status: string | null
          transcript_error: string | null
          transcribed_at: string | null
          backup_url: string | null
          chapter_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          duration_seconds: number | null
          file_ref: string | null
          id: string
          is_downloadable: boolean
          order: number
          primary_url: string | null
          published_at: string | null
          title: string
          transcript: string | null
          type: Database["public"]["Enums"]["content_type"]
          updated_at: string
          version: number
          video_index: Json | null
        }
        Insert: {
          subtitles_vtt?: string | null
          transcript_status?: string | null
          transcript_error?: string | null
          transcribed_at?: string | null
          backup_url?: string | null
          chapter_id: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          duration_seconds?: number | null
          file_ref?: string | null
          id?: string
          is_downloadable?: boolean
          order?: number
          primary_url?: string | null
          published_at?: string | null
          title: string
          transcript?: string | null
          type: Database["public"]["Enums"]["content_type"]
          updated_at?: string
          version?: number
          video_index?: Json | null
        }
        Update: {
          subtitles_vtt?: string | null
          transcript_status?: string | null
          transcript_error?: string | null
          transcribed_at?: string | null
          backup_url?: string | null
          chapter_id?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          duration_seconds?: number | null
          file_ref?: string | null
          id?: string
          is_downloadable?: boolean
          order?: number
          primary_url?: string | null
          published_at?: string | null
          title?: string
          transcript?: string | null
          type?: Database["public"]["Enums"]["content_type"]
          updated_at?: string
          version?: number
          video_index?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "content_items_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      content_progress: {
        Row: {
          completed: boolean
          content_item_id: string
          first_viewed_at: string | null
          id: string
          last_position: number | null
          student_id: string
          updated_at: string
          watch_seconds: number
        }
        Insert: {
          completed?: boolean
          content_item_id: string
          first_viewed_at?: string | null
          id?: string
          last_position?: number | null
          student_id: string
          updated_at?: string
          watch_seconds?: number
        }
        Update: {
          completed?: boolean
          content_item_id?: string
          first_viewed_at?: string | null
          id?: string
          last_position?: number | null
          student_id?: string
          updated_at?: string
          watch_seconds?: number
        }
        Relationships: [
          {
            foreignKeyName: "content_progress_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_progress_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_progress_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      content_versions: {
        Row: {
          backup_url: string | null
          change_note: string | null
          changed_by: string | null
          content_item_id: string
          created_at: string
          file_ref: string | null
          id: string
          primary_url: string | null
          version: number
        }
        Insert: {
          backup_url?: string | null
          change_note?: string | null
          changed_by?: string | null
          content_item_id: string
          created_at?: string
          file_ref?: string | null
          id?: string
          primary_url?: string | null
          version: number
        }
        Update: {
          backup_url?: string | null
          change_note?: string | null
          changed_by?: string | null
          content_item_id?: string
          created_at?: string
          file_ref?: string | null
          id?: string
          primary_url?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "content_versions_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_versions_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_versions_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
        ]
      }
      course_reviews: {
        Row: {
          checklist: Json
          completed_at: string | null
          created_at: string
          due_date: string | null
          id: string
          notes: string | null
          outcome: string | null
          reviewer_id: string | null
          subject_id: string
        }
        Insert: {
          checklist?: Json
          completed_at?: string | null
          created_at?: string
          due_date?: string | null
          id?: string
          notes?: string | null
          outcome?: string | null
          reviewer_id?: string | null
          subject_id: string
        }
        Update: {
          checklist?: Json
          completed_at?: string | null
          created_at?: string
          due_date?: string | null
          id?: string
          notes?: string | null
          outcome?: string | null
          reviewer_id?: string | null
          subject_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_reviews_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_reviews_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      data_retention: {
        Row: {
          entity: string
          note: string | null
          retain_years: number
          updated_at: string
        }
        Insert: {
          entity: string
          note?: string | null
          retain_years: number
          updated_at?: string
        }
        Update: {
          entity?: string
          note?: string | null
          retain_years?: number
          updated_at?: string
        }
        Relationships: []
      }
      enrolments: {
        Row: {
          application_id: string | null
          batch_id: string
          cgpa: number | null
          created_at: string
          credits_earned: number
          current_semester: number
          enrolment_id: string
          id: string
          id_card_ref: string | null
          program_id: string
          status: Database["public"]["Enums"]["student_status"]
          status_history: Json
          student_id: string
          updated_at: string
          workspace_email: string | null
        }
        Insert: {
          application_id?: string | null
          batch_id: string
          cgpa?: number | null
          created_at?: string
          credits_earned?: number
          current_semester?: number
          enrolment_id: string
          id?: string
          id_card_ref?: string | null
          program_id: string
          status?: Database["public"]["Enums"]["student_status"]
          status_history?: Json
          student_id: string
          updated_at?: string
          workspace_email?: string | null
        }
        Update: {
          application_id?: string | null
          batch_id?: string
          cgpa?: number | null
          created_at?: string
          credits_earned?: number
          current_semester?: number
          enrolment_id?: string
          id?: string
          id_card_ref?: string | null
          program_id?: string
          status?: Database["public"]["Enums"]["student_status"]
          status_history?: Json
          student_id?: string
          updated_at?: string
          workspace_email?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "enrolments_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrolments_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrolments_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrolments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrolments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      evaluations: {
        Row: {
          created_at: string
          evaluator_id: string | null
          exam_attempt_id: string
          id: string
          marks: Json
          moderated_by: string | null
          moderated_total: number | null
          re_evaluation_request: Json | null
          status: string
          total: number | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          evaluator_id?: string | null
          exam_attempt_id: string
          id?: string
          marks?: Json
          moderated_by?: string | null
          moderated_total?: number | null
          re_evaluation_request?: Json | null
          status?: string
          total?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          evaluator_id?: string | null
          exam_attempt_id?: string
          id?: string
          marks?: Json
          moderated_by?: string | null
          moderated_total?: number | null
          re_evaluation_request?: Json | null
          status?: string
          total?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "evaluations_evaluator_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evaluations_evaluator_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evaluations_exam_attempt_id_fkey"
            columns: ["exam_attempt_id"]
            isOneToOne: false
            referencedRelation: "exam_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evaluations_moderated_by_fkey"
            columns: ["moderated_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evaluations_moderated_by_fkey"
            columns: ["moderated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_attempts: {
        Row: {
          answers: Json
          auto_score: number | null
          created_at: string
          device_info: Json | null
          exam_id: string
          flags: Json
          id: string
          identity_check: Json | null
          ip: string | null
          last_saved_at: string | null
          paper_id: string | null
          proctoring_session_id: string | null
          scratchpad_data: Json
          started_at: string | null
          status: string
          student_id: string
          submitted_at: string | null
        }
        Insert: {
          answers?: Json
          auto_score?: number | null
          created_at?: string
          device_info?: Json | null
          exam_id: string
          flags?: Json
          id?: string
          identity_check?: Json | null
          ip?: string | null
          last_saved_at?: string | null
          paper_id?: string | null
          proctoring_session_id?: string | null
          scratchpad_data?: Json
          started_at?: string | null
          status?: string
          student_id: string
          submitted_at?: string | null
        }
        Update: {
          answers?: Json
          auto_score?: number | null
          created_at?: string
          device_info?: Json | null
          exam_id?: string
          flags?: Json
          id?: string
          identity_check?: Json | null
          ip?: string | null
          last_saved_at?: string | null
          paper_id?: string | null
          proctoring_session_id?: string | null
          scratchpad_data?: Json
          started_at?: string | null
          status?: string
          student_id?: string
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exam_attempts_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_attempts_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_registrations: {
        Row: {
          created_at: string
          exam_id: string
          hall_ticket_no: string
          hall_ticket_pdf_ref: string | null
          id: string
          student_id: string
        }
        Insert: {
          created_at?: string
          exam_id: string
          hall_ticket_no: string
          hall_ticket_pdf_ref?: string | null
          id?: string
          student_id: string
        }
        Update: {
          created_at?: string
          exam_id?: string
          hall_ticket_no?: string
          hall_ticket_pdf_ref?: string | null
          id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_registrations_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_registrations_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_registrations_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_schedules: {
        Row: {
          batch_semester_id: string
          created_at: string
          id: string
          name: string
          registration_close: string | null
          registration_open: string | null
          type: Database["public"]["Enums"]["exam_type"]
        }
        Insert: {
          batch_semester_id: string
          created_at?: string
          id?: string
          name: string
          registration_close?: string | null
          registration_open?: string | null
          type?: Database["public"]["Enums"]["exam_type"]
        }
        Update: {
          batch_semester_id?: string
          created_at?: string
          id?: string
          name?: string
          registration_close?: string | null
          registration_open?: string | null
          type?: Database["public"]["Enums"]["exam_type"]
        }
        Relationships: [
          {
            foreignKeyName: "exam_schedules_batch_semester_id_fkey"
            columns: ["batch_semester_id"]
            isOneToOne: false
            referencedRelation: "batch_semesters"
            referencedColumns: ["id"]
          },
        ]
      }
      exams: {
        Row: {
          enabled: boolean
          enabled_at: string | null
          enabled_by: string | null
          created_at: string
          duration_minutes: number
          ends_at: string
          exam_schedule_id: string
          grace_minutes: number
          id: string
          max_marks: number
          paper_id: string | null
          paper_ids: string[] | null
          pass_marks: number
          proctoring_config: Json
          starts_at: string
          subject_id: string
        }
        Insert: {
          enabled?: boolean
          enabled_at?: string | null
          enabled_by?: string | null
          created_at?: string
          duration_minutes?: number
          ends_at: string
          exam_schedule_id: string
          grace_minutes?: number
          id?: string
          max_marks?: number
          paper_id?: string | null
          paper_ids?: string[] | null
          pass_marks?: number
          proctoring_config?: Json
          starts_at: string
          subject_id: string
        }
        Update: {
          enabled?: boolean
          enabled_at?: string | null
          enabled_by?: string | null
          created_at?: string
          duration_minutes?: number
          ends_at?: string
          exam_schedule_id?: string
          grace_minutes?: number
          id?: string
          max_marks?: number
          paper_id?: string | null
          paper_ids?: string[] | null
          pass_marks?: number
          proctoring_config?: Json
          starts_at?: string
          subject_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exams_exam_schedule_id_fkey"
            columns: ["exam_schedule_id"]
            isOneToOne: false
            referencedRelation: "exam_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exams_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exams_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
                    {
            foreignKeyName: "exams_enabled_by_fkey"
            columns: ["enabled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_heads: {
        Row: {
          amount: number
          created_at: string
          due_days: number | null
          id: string
          instalment_no: number | null
          name: string
          program_id: string | null
          semester: number | null
        }
        Insert: {
          amount: number
          created_at?: string
          due_days?: number | null
          id?: string
          instalment_no?: number | null
          name: string
          program_id?: string | null
          semester?: number | null
        }
        Update: {
          amount?: number
          created_at?: string
          due_days?: number | null
          id?: string
          instalment_no?: number | null
          name?: string
          program_id?: string | null
          semester?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fee_heads_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback_forms: {
        Row: {
          batch_semester_id: string | null
          comments: string | null
          created_at: string
          id: string
          ratings: Json
          student_id: string
          subject_id: string | null
          type: string
        }
        Insert: {
          batch_semester_id?: string | null
          comments?: string | null
          created_at?: string
          id?: string
          ratings?: Json
          student_id: string
          subject_id?: string | null
          type: string
        }
        Update: {
          batch_semester_id?: string | null
          comments?: string | null
          created_at?: string
          id?: string
          ratings?: Json
          student_id?: string
          subject_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_forms_batch_semester_id_fkey"
            columns: ["batch_semester_id"]
            isOneToOne: false
            referencedRelation: "batch_semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_forms_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_forms_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_forms_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_posts: {
        Row: {
          author_id: string
          body: string
          created_at: string
          faculty_pinned: boolean
          id: string
          likes: number
          parent_id: string | null
          thread_id: string
        }
        Insert: {
          author_id: string
          body: string
          created_at?: string
          faculty_pinned?: boolean
          id?: string
          likes?: number
          parent_id?: string | null
          thread_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          faculty_pinned?: boolean
          id?: string
          likes?: number
          parent_id?: string | null
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "forum_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_posts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "forum_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_threads: {
        Row: {
          author_id: string
          body: string | null
          created_at: string
          group_id: string | null
          id: string
          likes: number
          locked: boolean
          pinned: boolean
          reply_count: number
          subject_id: string | null
          title: string
          updated_at: string
          module_id: string | null
        }
        Insert: {
          author_id: string
          body?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          likes?: number
          locked?: boolean
          pinned?: boolean
          reply_count?: number
          subject_id?: string | null
          title: string
          updated_at?: string
          module_id?: string | null
        }
        Update: {
          author_id?: string
          body?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          likes?: number
          locked?: boolean
          pinned?: boolean
          reply_count?: number
          subject_id?: string | null
          title?: string
          updated_at?: string
          module_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "forum_threads_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_threads_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_threads_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forum_threads_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
                    {
            foreignKeyName: "forum_threads_module_id_fkey"
            columns: ["module_id"]
            isOneToOne: false
            referencedRelation: "modules"
            referencedColumns: ["id"]
          },
        ]
      }
      group_members: {
        Row: {
          group_id: string
          joined_at: string
          role: string
          user_id: string
        }
        Insert: {
          group_id: string
          joined_at?: string
          role?: string
          user_id: string
        }
        Update: {
          group_id?: string
          joined_at?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          batch_id: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          subject_id: string | null
          type: string
        }
        Insert: {
          batch_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          subject_id?: string | null
          type?: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          subject_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "groups_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "groups_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "groups_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "groups_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      help_articles: {
        Row: {
          audience: string
          body_md: string
          id: string
          order: number | null
          slug: string
          title: string
          updated_at: string
        }
        Insert: {
          audience?: string
          body_md: string
          id?: string
          order?: number | null
          slug: string
          title: string
          updated_at?: string
        }
        Update: {
          audience?: string
          body_md?: string
          id?: string
          order?: number | null
          slug?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      identity_sessions: {
        Row: {
          application_id: string
          created_at: string
          expires_at: string
          provider: string
          ref: string
          state: Json
        }
        Insert: {
          application_id: string
          created_at?: string
          expires_at?: string
          provider: string
          ref: string
          state?: Json
        }
        Update: {
          application_id?: string
          created_at?: string
          expires_at?: string
          provider?: string
          ref?: string
          state?: Json
        }
        Relationships: [
          {
            foreignKeyName: "identity_sessions_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount: number
          application_id: string | null
          created_at: string
          description: string | null
          due_at: string | null
          enrolment_id: string | null
          id: string
          invoice_no: string
          line_items: Json
          paid_at: string | null
          status: string
          student_id: string
        }
        Insert: {
          amount: number
          application_id?: string | null
          created_at?: string
          description?: string | null
          due_at?: string | null
          enrolment_id?: string | null
          id?: string
          invoice_no: string
          line_items?: Json
          paid_at?: string | null
          status?: string
          student_id: string
        }
        Update: {
          amount?: number
          application_id?: string | null
          created_at?: string
          description?: string | null
          due_at?: string | null
          enrolment_id?: string | null
          id?: string
          invoice_no?: string
          line_items?: Json
          paid_at?: string | null
          status?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_enrolment_id_fkey"
            columns: ["enrolment_id"]
            isOneToOne: false
            referencedRelation: "enrolments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      journals: {
        Row: {
          body: string
          created_at: string
          id: string
          shared_with_faculty: boolean
          student_id: string
          subject_id: string
          title: string
          updated_at: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          shared_with_faculty?: boolean
          student_id: string
          subject_id: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          shared_with_faculty?: boolean
          student_id?: string
          subject_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "journals_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journals_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journals_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      mentor_assignments: {
        Row: {
          active: boolean
          batch_id: string | null
          created_at: string
          id: string
          mentor_id: string
          student_id: string
        }
        Insert: {
          active?: boolean
          batch_id?: string | null
          created_at?: string
          id?: string
          mentor_id: string
          student_id: string
        }
        Update: {
          active?: boolean
          batch_id?: string | null
          created_at?: string
          id?: string
          mentor_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mentor_assignments_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mentor_assignments_mentor_id_fkey"
            columns: ["mentor_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mentor_assignments_mentor_id_fkey"
            columns: ["mentor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mentor_assignments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mentor_assignments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mentor_interactions: {
        Row: {
          channel: string
          created_at: string
          escalated: boolean
          id: string
          mentor_id: string
          note: string | null
          occurred_at: string
          student_id: string
        }
        Insert: {
          channel?: string
          created_at?: string
          escalated?: boolean
          id?: string
          mentor_id: string
          note?: string | null
          occurred_at?: string
          student_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          escalated?: boolean
          id?: string
          mentor_id?: string
          note?: string | null
          occurred_at?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mentor_interactions_mentor_id_fkey"
            columns: ["mentor_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mentor_interactions_mentor_id_fkey"
            columns: ["mentor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mentor_interactions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mentor_interactions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      modules: {
        Row: {
          created_at: string
          description: string | null
          id: string
          order: number
          subject_id: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          order?: number
          subject_id: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          order?: number
          subject_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "modules_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_templates: {
        Row: {
          body: string
          channels: Database["public"]["Enums"]["notification_channel"][]
          key: string
          sms: string | null
          subject: string
          updated_at: string
        }
        Insert: {
          body: string
          channels?: Database["public"]["Enums"]["notification_channel"][]
          key: string
          sms?: string | null
          subject: string
          updated_at?: string
        }
        Update: {
          body?: string
          channels?: Database["public"]["Enums"]["notification_channel"][]
          key?: string
          sms?: string | null
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          delivered_channels: Database["public"]["Enums"]["notification_channel"][]
          id: string
          link: string | null
          payload: Json | null
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          delivered_channels?: Database["public"]["Enums"]["notification_channel"][]
          id?: string
          link?: string | null
          payload?: Json | null
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          delivered_channels?: Database["public"]["Enums"]["notification_channel"][]
          id?: string
          link?: string | null
          payload?: Json | null
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      otp_codes: {
        Row: {
          attempts: number
          channel: string
          code: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          purpose: string
          target: string
        }
        Insert: {
          attempts?: number
          channel: string
          code: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          purpose?: string
          target: string
        }
        Update: {
          attempts?: number
          channel?: string
          code?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          purpose?: string
          target?: string
        }
        Relationships: []
      }
      papers: {
        Row: {
          created_at: string
          created_by: string | null
          generation_rules: Json
          id: string
          locked: boolean
          question_ids: string[]
          set_no: number
          subject_id: string
          title: string
          total_marks: number | null
          approved: boolean
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          generation_rules?: Json
          id?: string
          locked?: boolean
          question_ids?: string[]
          set_no?: number
          subject_id: string
          title: string
          total_marks?: number | null
          approved?: boolean
        }
        Update: {
          created_at?: string
          created_by?: string | null
          generation_rules?: Json
          id?: string
          locked?: boolean
          question_ids?: string[]
          set_no?: number
          subject_id?: string
          title?: string
          total_marks?: number | null
          approved?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "papers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "papers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "papers_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          gateway: string
          id: string
          invoice_id: string
          order_id: string | null
          payment_id: string | null
          raw: Json | null
          receipt_no: string | null
          receipt_pdf_ref: string | null
          status: string
          student_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          gateway?: string
          id?: string
          invoice_id: string
          order_id?: string | null
          payment_id?: string | null
          raw?: Json | null
          receipt_no?: string | null
          receipt_pdf_ref?: string | null
          status?: string
          student_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          gateway?: string
          id?: string
          invoice_id?: string
          order_id?: string | null
          payment_id?: string | null
          raw?: Json | null
          receipt_no?: string | null
          receipt_pdf_ref?: string | null
          status?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "platform_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "platform_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      proctoring_sessions: {
        Row: {
          created_at: string
          exam_attempt_id: string
          flags: Json
          id: string
          legal_hold: boolean
          proctor_notes: Json
          retention_until: string
          session_ref: string | null
          vendor: string
          video_ref: string | null
        }
        Insert: {
          created_at?: string
          exam_attempt_id: string
          flags?: Json
          id?: string
          legal_hold?: boolean
          proctor_notes?: Json
          retention_until: string
          session_ref?: string | null
          vendor?: string
          video_ref?: string | null
        }
        Update: {
          created_at?: string
          exam_attempt_id?: string
          flags?: Json
          id?: string
          legal_hold?: boolean
          proctor_notes?: Json
          retention_until?: string
          session_ref?: string | null
          vendor?: string
          video_ref?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "proctoring_sessions_exam_attempt_id_fkey"
            columns: ["exam_attempt_id"]
            isOneToOne: false
            referencedRelation: "exam_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          aadhaar_ref: string | null
          aadhaar_verified: boolean
          abc_id: string | null
          address: Json | null
          category: string | null
          created_at: string
          dob: string | null
          email: string | null
          full_name: string
          gender: string | null
          id: string
          identity_provider: string | null
          is_active: boolean
          last_login_at: string | null
          low_bandwidth: boolean
          mfa_enrolled: boolean
          mobile: string | null
          notification_prefs: Json
          photo_url: string | null
          roles: Database["public"]["Enums"]["user_role"][]
          updated_at: string
        }
        Insert: {
          aadhaar_ref?: string | null
          aadhaar_verified?: boolean
          abc_id?: string | null
          address?: Json | null
          category?: string | null
          created_at?: string
          dob?: string | null
          email?: string | null
          full_name?: string
          gender?: string | null
          id: string
          identity_provider?: string | null
          is_active?: boolean
          last_login_at?: string | null
          low_bandwidth?: boolean
          mfa_enrolled?: boolean
          mobile?: string | null
          notification_prefs?: Json
          photo_url?: string | null
          roles?: Database["public"]["Enums"]["user_role"][]
          updated_at?: string
        }
        Update: {
          aadhaar_ref?: string | null
          aadhaar_verified?: boolean
          abc_id?: string | null
          address?: Json | null
          category?: string | null
          created_at?: string
          dob?: string | null
          email?: string | null
          full_name?: string
          gender?: string | null
          id?: string
          identity_provider?: string | null
          is_active?: boolean
          last_login_at?: string | null
          low_bandwidth?: boolean
          mfa_enrolled?: boolean
          mobile?: string | null
          notification_prefs?: Json
          photo_url?: string | null
          roles?: Database["public"]["Enums"]["user_role"][]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_id_fkey"
            columns: ["id"]
            isOneToOne: false
            referencedRelation: "auth.users"
            referencedColumns: ["id"]
          },
        ]
      }
      programs: {
        Row: {
          active: boolean
          certificate_template: Json
          code: string
          created_at: string
          degree_rules: Json
          description: string | null
          duration_semesters: number
          eligibility_criteria: Json
          fee_structure: Json
          grading_scheme: Json
          id: string
          image_url: string | null
          internal_weightage: Json
          level: string
          name: string
          pass_percent: number
          promotion_rules: Json
          total_credits: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          certificate_template?: Json
          code: string
          created_at?: string
          degree_rules?: Json
          description?: string | null
          duration_semesters?: number
          eligibility_criteria?: Json
          fee_structure?: Json
          grading_scheme?: Json
          id?: string
          image_url?: string | null
          internal_weightage?: Json
          level?: string
          name: string
          pass_percent?: number
          promotion_rules?: Json
          total_credits?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          certificate_template?: Json
          code?: string
          created_at?: string
          degree_rules?: Json
          description?: string | null
          duration_semesters?: number
          eligibility_criteria?: Json
          fee_structure?: Json
          grading_scheme?: Json
          id?: string
          image_url?: string | null
          internal_weightage?: Json
          level?: string
          name?: string
          pass_percent?: number
          promotion_rules?: Json
          total_credits?: number
          updated_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          created_at: string
          endpoint: string
          id: string
          keys: Json
          user_id: string
        }
        Insert: {
          created_at?: string
          endpoint: string
          id?: string
          keys: Json
          user_id: string
        }
        Update: {
          created_at?: string
          endpoint?: string
          id?: string
          keys?: Json
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      question_bank: {
        Row: {
          answer: Json | null
          body: Json
          chapter_id: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          difficulty: string
          id: string
          marks: number
          subject_id: string
          tags: string[] | null
          type: Database["public"]["Enums"]["question_type"]
          updated_at: string
          exam_only: boolean
        }
        Insert: {
          answer?: Json | null
          body: Json
          chapter_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          difficulty?: string
          id?: string
          marks?: number
          subject_id: string
          tags?: string[] | null
          type: Database["public"]["Enums"]["question_type"]
          updated_at?: string
          exam_only?: boolean
        }
        Update: {
          answer?: Json | null
          body?: Json
          chapter_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          difficulty?: string
          id?: string
          marks?: number
          subject_id?: string
          tags?: string[] | null
          type?: Database["public"]["Enums"]["question_type"]
          updated_at?: string
          exam_only?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "question_bank_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_bank_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_bank_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_bank_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_attempts: {
        Row: {
          answers: Json | null
          created_at: string
          id: string
          max_score: number | null
          passed: boolean | null
          question_ids: string[] | null
          quiz_id: string
          score: number | null
          started_at: string
          student_id: string
          submitted_at: string | null
        }
        Insert: {
          answers?: Json | null
          created_at?: string
          id?: string
          max_score?: number | null
          passed?: boolean | null
          question_ids?: string[] | null
          quiz_id: string
          score?: number | null
          started_at?: string
          student_id: string
          submitted_at?: string | null
        }
        Update: {
          answers?: Json | null
          created_at?: string
          id?: string
          max_score?: number | null
          passed?: boolean | null
          question_ids?: string[] | null
          quiz_id?: string
          score?: number | null
          started_at?: string
          student_id?: string
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quiz_attempts_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      quizzes: {
        Row: {
          quiz_type: string
          attempts_allowed: number
          chapter_id: string | null
          content_item_id: string | null
          created_at: string
          created_by: string | null
          id: string
          is_embedded_in_video: boolean
          pass_percent: number
          published: boolean
          question_ids: string[] | null
          randomise: boolean
          selection_rules: Json
          subject_id: string | null
          time_limit_minutes: number | null
          title: string
          updated_at: string
          video_timestamp: number | null
          due_at: string | null
        }
        Insert: {
          quiz_type?: string
          attempts_allowed?: number
          chapter_id?: string | null
          content_item_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_embedded_in_video?: boolean
          pass_percent?: number
          published?: boolean
          question_ids?: string[] | null
          randomise?: boolean
          selection_rules?: Json
          subject_id?: string | null
          time_limit_minutes?: number | null
          title: string
          updated_at?: string
          video_timestamp?: number | null
          due_at?: string | null
        }
        Update: {
          quiz_type?: string
          attempts_allowed?: number
          chapter_id?: string | null
          content_item_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_embedded_in_video?: boolean
          pass_percent?: number
          published?: boolean
          question_ids?: string[] | null
          randomise?: boolean
          selection_rules?: Json
          subject_id?: string | null
          time_limit_minutes?: number | null
          title?: string
          updated_at?: string
          video_timestamp?: number | null
          due_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quizzes_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quizzes_content_item_id_fkey"
            columns: ["content_item_id"]
            isOneToOne: false
            referencedRelation: "content_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quizzes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quizzes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quizzes_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      refunds: {
        Row: {
          amount: number
          approver_id: string | null
          created_at: string
          gateway_refund_id: string | null
          id: string
          payment_id: string
          reason: string | null
          status: string
          student_id: string
          updated_at: string
        }
        Insert: {
          amount: number
          approver_id?: string | null
          created_at?: string
          gateway_refund_id?: string | null
          id?: string
          payment_id: string
          reason?: string | null
          status?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          approver_id?: string | null
          created_at?: string
          gateway_refund_id?: string | null
          id?: string
          payment_id?: string
          reason?: string | null
          status?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "refunds_approver_id_fkey"
            columns: ["approver_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refunds_approver_id_fkey"
            columns: ["approver_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refunds_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refunds_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refunds_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      results: {
        Row: {
          batch_semester_id: string
          created_at: string
          enrolment_id: string
          external_marks: number | null
          grade: string | null
          grade_points: number | null
          id: string
          internal_marks: number | null
          published: boolean
          status: Database["public"]["Enums"]["result_status"]
          subject_id: string
          total: number | null
          updated_at: string
          grace_marks: number
        }
        Insert: {
          batch_semester_id: string
          created_at?: string
          enrolment_id: string
          external_marks?: number | null
          grade?: string | null
          grade_points?: number | null
          id?: string
          internal_marks?: number | null
          published?: boolean
          status?: Database["public"]["Enums"]["result_status"]
          subject_id: string
          total?: number | null
          updated_at?: string
          grace_marks?: number
        }
        Update: {
          batch_semester_id?: string
          created_at?: string
          enrolment_id?: string
          external_marks?: number | null
          grade?: string | null
          grade_points?: number | null
          id?: string
          internal_marks?: number | null
          published?: boolean
          status?: Database["public"]["Enums"]["result_status"]
          subject_id?: string
          total?: number | null
          updated_at?: string
          grace_marks?: number
        }
        Relationships: [
          {
            foreignKeyName: "results_batch_semester_id_fkey"
            columns: ["batch_semester_id"]
            isOneToOne: false
            referencedRelation: "batch_semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "results_enrolment_id_fkey"
            columns: ["enrolment_id"]
            isOneToOne: false
            referencedRelation: "enrolments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "results_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      semester_results: {
        Row: {
          backlogs: number | null
          batch_semester_id: string
          created_at: string
          credits_earned: number | null
          enrolment_id: string
          id: string
          marksheet_ref: string | null
          outcome: string | null
          override_reason: string | null
          published_at: string | null
          sgpa: number | null
        }
        Insert: {
          backlogs?: number | null
          batch_semester_id: string
          created_at?: string
          credits_earned?: number | null
          enrolment_id: string
          id?: string
          marksheet_ref?: string | null
          outcome?: string | null
          override_reason?: string | null
          published_at?: string | null
          sgpa?: number | null
        }
        Update: {
          backlogs?: number | null
          batch_semester_id?: string
          created_at?: string
          credits_earned?: number | null
          enrolment_id?: string
          id?: string
          marksheet_ref?: string | null
          outcome?: string | null
          override_reason?: string | null
          published_at?: string | null
          sgpa?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "semester_results_batch_semester_id_fkey"
            columns: ["batch_semester_id"]
            isOneToOne: false
            referencedRelation: "batch_semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "semester_results_enrolment_id_fkey"
            columns: ["enrolment_id"]
            isOneToOne: false
            referencedRelation: "enrolments"
            referencedColumns: ["id"]
          },
        ]
      }
      semesters: {
        Row: {
          created_at: string
          credits_required: number
          id: string
          number: number
          program_id: string
        }
        Insert: {
          created_at?: string
          credits_required?: number
          id?: string
          number: number
          program_id: string
        }
        Update: {
          created_at?: string
          credits_required?: number
          id?: string
          number?: number
          program_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "semesters_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      session_chat: {
        Row: {
          created_at: string
          id: string
          message: string
          session_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          message: string
          session_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_chat_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_chat_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_chat_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions: {
        Row: {
          attendance_synced_at: string | null
          audio_only: boolean
          batch_semester_id: string
          chapter_id: string | null
          created_at: string
          ends_at: string
          faculty_id: string | null
          guest_name: string | null
          id: string
          is_guest_session: boolean
          join_url: string | null
          provider: Database["public"]["Enums"]["session_provider"]
          recording_url: string | null
          starts_at: string
          status: string
          subject_id: string
          teams_meeting_id: string | null
          title: string | null
          updated_at: string
        }
        Insert: {
          attendance_synced_at?: string | null
          audio_only?: boolean
          batch_semester_id: string
          chapter_id?: string | null
          created_at?: string
          ends_at: string
          faculty_id?: string | null
          guest_name?: string | null
          id?: string
          is_guest_session?: boolean
          join_url?: string | null
          provider?: Database["public"]["Enums"]["session_provider"]
          recording_url?: string | null
          starts_at: string
          status?: string
          subject_id: string
          teams_meeting_id?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          attendance_synced_at?: string | null
          audio_only?: boolean
          batch_semester_id?: string
          chapter_id?: string | null
          created_at?: string
          ends_at?: string
          faculty_id?: string | null
          guest_name?: string | null
          id?: string
          is_guest_session?: boolean
          join_url?: string | null
          provider?: Database["public"]["Enums"]["session_provider"]
          recording_url?: string | null
          starts_at?: string
          status?: string
          subject_id?: string
          teams_meeting_id?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sessions_batch_semester_id_fkey"
            columns: ["batch_semester_id"]
            isOneToOne: false
            referencedRelation: "batch_semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sessions_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      status_transitions: {
        Row: {
          actor_id: string | null
          created_at: string
          entity_id: string
          entity_type: string
          from_status: string | null
          id: string
          reason: string | null
          to_status: string
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          from_status?: string | null
          id?: string
          reason?: string | null
          to_status: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          from_status?: string | null
          id?: string
          reason?: string | null
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "status_transitions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "status_transitions_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      subject_faculty: {
        Row: {
          batch_id: string | null
          created_at: string
          faculty_id: string
          id: string
          subject_id: string
        }
        Insert: {
          batch_id?: string | null
          created_at?: string
          faculty_id: string
          id?: string
          subject_id: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          faculty_id?: string
          id?: string
          subject_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subject_faculty_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subject_faculty_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subject_faculty_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subject_faculty_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      subjects: {
        Row: {
          code: string
          created_at: string
          credits: number
          description: string | null
          id: string
          image_url: string | null
          name: string
          program_id: string
          semester_id: string
          type: Database["public"]["Enums"]["subject_type"]
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          credits?: number
          description?: string | null
          id?: string
          image_url?: string | null
          name: string
          program_id: string
          semester_id: string
          type?: Database["public"]["Enums"]["subject_type"]
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          credits?: number
          description?: string | null
          id?: string
          image_url?: string | null
          name?: string
          program_id?: string
          semester_id?: string
          type?: Database["public"]["Enums"]["subject_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subjects_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subjects_semester_id_fkey"
            columns: ["semester_id"]
            isOneToOne: false
            referencedRelation: "semesters"
            referencedColumns: ["id"]
          },
        ]
      }
      submissions: {
        Row: {
          assignment_id: string
          attempt_no: number
          created_at: string
          feedback: string | null
          file_ref: string | null
          graded_at: string | null
          graded_by: string | null
          id: string
          marks: number | null
          peer_reviews: Json | null
          rubric_scores: Json | null
          similarity_report_url: string | null
          similarity_score: number | null
          student_id: string
          submitted_at: string
          text_answer: string | null
        }
        Insert: {
          assignment_id: string
          attempt_no?: number
          created_at?: string
          feedback?: string | null
          file_ref?: string | null
          graded_at?: string | null
          graded_by?: string | null
          id?: string
          marks?: number | null
          peer_reviews?: Json | null
          rubric_scores?: Json | null
          similarity_report_url?: string | null
          similarity_score?: number | null
          student_id: string
          submitted_at?: string
          text_answer?: string | null
        }
        Update: {
          assignment_id?: string
          attempt_no?: number
          created_at?: string
          feedback?: string | null
          file_ref?: string | null
          graded_at?: string | null
          graded_by?: string | null
          id?: string
          marks?: number | null
          peer_reviews?: Json | null
          rubric_scores?: Json | null
          similarity_report_url?: string | null
          similarity_score?: number | null
          student_id?: string
          submitted_at?: string
          text_answer?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "submissions_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "submissions_graded_by_fkey"
            columns: ["graded_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "submissions_graded_by_fkey"
            columns: ["graded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "submissions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "submissions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          assigned_to: string | null
          body: string
          category: string
          created_at: string
          id: string
          replies: Json
          status: string
          subject: string
          updated_at: string
          user_id: string
          ticket_no: string | null
          priority: string
          subject_id: string | null
          first_response_at: string | null
          resolved_at: string | null
        }
        Insert: {
          assigned_to?: string | null
          body: string
          category?: string
          created_at?: string
          id?: string
          replies?: Json
          status?: string
          subject: string
          updated_at?: string
          user_id: string
          ticket_no?: string | null
          priority?: string
          subject_id?: string | null
          first_response_at?: string | null
          resolved_at?: string | null
        }
        Update: {
          assigned_to?: string | null
          body?: string
          category?: string
          created_at?: string
          id?: string
          replies?: Json
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string
          ticket_no?: string | null
          priority?: string
          subject_id?: string | null
          first_response_at?: string | null
          resolved_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_tickets_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_tickets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_tickets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
                    {
            foreignKeyName: "support_tickets_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      timetable_templates: {
        Row: {
          batch_semester_id: string
          created_at: string
          id: string
          updated_at: string
          weekly_grid: Json
        }
        Insert: {
          batch_semester_id: string
          created_at?: string
          id?: string
          updated_at?: string
          weekly_grid?: Json
        }
        Update: {
          batch_semester_id?: string
          created_at?: string
          id?: string
          updated_at?: string
          weekly_grid?: Json
        }
        Relationships: [
          {
            foreignKeyName: "timetable_templates_batch_semester_id_fkey"
            columns: ["batch_semester_id"]
            isOneToOne: true
            referencedRelation: "batch_semesters"
            referencedColumns: ["id"]
          },
        ]
      }
      wiki_revisions: {
        Row: {
          body: string
          created_at: string
          edited_by: string | null
          id: string
          version: number
          wiki_id: string
        }
        Insert: {
          body: string
          created_at?: string
          edited_by?: string | null
          id?: string
          version: number
          wiki_id: string
        }
        Update: {
          body?: string
          created_at?: string
          edited_by?: string | null
          id?: string
          version?: number
          wiki_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wiki_revisions_edited_by_fkey"
            columns: ["edited_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wiki_revisions_edited_by_fkey"
            columns: ["edited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wiki_revisions_wiki_id_fkey"
            columns: ["wiki_id"]
            isOneToOne: false
            referencedRelation: "wikis"
            referencedColumns: ["id"]
          },
        ]
      }
      wikis: {
        Row: {
          body: string
          created_at: string
          group_id: string
          id: string
          title: string
          updated_at: string
          updated_by: string | null
          version: number
        }
        Insert: {
          body?: string
          created_at?: string
          group_id: string
          id?: string
          title: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          body?: string
          created_at?: string
          group_id?: string
          id?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "wikis_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wikis_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wikis_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      captcha_used: {
        Row: {
          challenge: string
          expires_at: string
        }
        Insert: {
          challenge: string
          expires_at: string
        }
        Update: {
          challenge?: string
          expires_at?: string
        }
        Relationships: []
      }
      compliance_items: {
        Row: {
          id: string
          section: string
          item: string
          status: string
          where_text: string | null
          note: string | null
          must_comply: boolean
          due_date: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          section: string
          item: string
          status?: string
          where_text?: string | null
          note?: string | null
          must_comply?: boolean
          due_date?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          section?: string
          item?: string
          status?: string
          where_text?: string | null
          note?: string | null
          must_comply?: boolean
          due_date?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "compliance_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      grace_marks: {
        Row: {
          id: string
          enrolment_id: string
          batch_semester_id: string
          subject_id: string
          marks: number
          remarks: string
          status: string
          requested_by: string
          decided_by: string | null
          decided_at: string | null
          decision_note: string | null
          created_at: string
        }
        Insert: {
          id?: string
          enrolment_id: string
          batch_semester_id: string
          subject_id: string
          marks: number
          remarks: string
          status?: string
          requested_by: string
          decided_by?: string | null
          decided_at?: string | null
          decision_note?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          enrolment_id?: string
          batch_semester_id?: string
          subject_id?: string
          marks?: number
          remarks?: string
          status?: string
          requested_by?: string
          decided_by?: string | null
          decided_at?: string | null
          decision_note?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "grace_marks_enrolment_id_fkey"
            columns: ["enrolment_id"]
            isOneToOne: false
            referencedRelation: "enrolments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grace_marks_batch_semester_id_fkey"
            columns: ["batch_semester_id"]
            isOneToOne: false
            referencedRelation: "batch_semesters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grace_marks_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grace_marks_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grace_marks_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mentor_advice: {
        Row: {
          id: string
          student_id: string
          mentor_id: string
          faculty_id: string
          subject_id: string | null
          advice: string
          status: string
          mentor_note: string | null
          created_at: string
          closed_at: string | null
        }
        Insert: {
          id?: string
          student_id: string
          mentor_id: string
          faculty_id: string
          subject_id?: string | null
          advice: string
          status?: string
          mentor_note?: string | null
          created_at?: string
          closed_at?: string | null
        }
        Update: {
          id?: string
          student_id?: string
          mentor_id?: string
          faculty_id?: string
          subject_id?: string | null
          advice?: string
          status?: string
          mentor_note?: string | null
          created_at?: string
          closed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mentor_advice_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mentor_advice_mentor_id_fkey"
            columns: ["mentor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mentor_advice_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mentor_advice_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      outcome_map: {
        Row: {
          co_id: string
          po_id: string
          level: number
        }
        Insert: {
          co_id: string
          po_id: string
          level: number
        }
        Update: {
          co_id?: string
          po_id?: string
          level?: number
        }
        Relationships: [
          {
            foreignKeyName: "outcome_map_co_id_fkey"
            columns: ["co_id"]
            isOneToOne: false
            referencedRelation: "subject_outcomes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outcome_map_po_id_fkey"
            columns: ["po_id"]
            isOneToOne: false
            referencedRelation: "subject_outcomes"
            referencedColumns: ["id"]
          },
        ]
      }
      question_paper_events: {
        Row: {
          id: string
          paper_id: string
          actor_id: string | null
          action: string
          remarks: string | null
          version: number | null
          created_at: string
        }
        Insert: {
          id?: string
          paper_id: string
          actor_id?: string | null
          action: string
          remarks?: string | null
          version?: number | null
          created_at?: string
        }
        Update: {
          id?: string
          paper_id?: string
          actor_id?: string | null
          action?: string
          remarks?: string | null
          version?: number | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_paper_events_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "question_papers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_paper_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      question_paper_questions: {
        Row: {
          id: string
          paper_id: string
          section_id: string
          order: number
          type: string
          text: string
          options: Json
          correct: string[]
          model_answer: string | null
          marks: number
          co_id: string | null
        }
        Insert: {
          id?: string
          paper_id: string
          section_id: string
          order: number
          type: string
          text: string
          options?: Json
          correct?: string[]
          model_answer?: string | null
          marks: number
          co_id?: string | null
        }
        Update: {
          id?: string
          paper_id?: string
          section_id?: string
          order?: number
          type?: string
          text?: string
          options?: Json
          correct?: string[]
          model_answer?: string | null
          marks?: number
          co_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "question_paper_questions_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "question_paper_sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_paper_questions_co_id_fkey"
            columns: ["co_id"]
            isOneToOne: false
            referencedRelation: "subject_outcomes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_paper_questions_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "question_papers"
            referencedColumns: ["id"]
          },
        ]
      }
      question_paper_sections: {
        Row: {
          id: string
          paper_id: string
          order: number
          title: string
          instructions: string | null
          attempt_count: number | null
        }
        Insert: {
          id?: string
          paper_id: string
          order: number
          title: string
          instructions?: string | null
          attempt_count?: number | null
        }
        Update: {
          id?: string
          paper_id?: string
          order?: number
          title?: string
          instructions?: string | null
          attempt_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "question_paper_sections_paper_id_fkey"
            columns: ["paper_id"]
            isOneToOne: false
            referencedRelation: "question_papers"
            referencedColumns: ["id"]
          },
        ]
      }
      question_papers: {
        Row: {
          id: string
          subject_id: string
          title: string
          duration_minutes: number
          instructions: string | null
          status: string
          version: number
          evaluator_id: string | null
          created_by: string
          submitted_at: string | null
          evaluated_by: string | null
          evaluated_at: string | null
          approved_by: string | null
          approved_at: string | null
          exam_paper_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          subject_id: string
          title: string
          duration_minutes?: number
          instructions?: string | null
          status?: string
          version?: number
          evaluator_id?: string | null
          created_by: string
          submitted_at?: string | null
          evaluated_by?: string | null
          evaluated_at?: string | null
          approved_by?: string | null
          approved_at?: string | null
          exam_paper_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          subject_id?: string
          title?: string
          duration_minutes?: number
          instructions?: string | null
          status?: string
          version?: number
          evaluator_id?: string | null
          created_by?: string
          submitted_at?: string | null
          evaluated_by?: string | null
          evaluated_at?: string | null
          approved_by?: string | null
          approved_at?: string | null
          exam_paper_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_papers_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_papers_evaluator_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_papers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_papers_evaluated_by_fkey"
            columns: ["evaluated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_papers_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_papers_exam_paper_id_fkey"
            columns: ["exam_paper_id"]
            isOneToOne: false
            referencedRelation: "papers"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_tasks: {
        Row: {
          id: string
          assignee_id: string
          title: string
          details: string | null
          category: string
          subject_id: string | null
          priority: string
          status: string
          source: string
          source_ref: string | null
          link: string | null
          remark: string | null
          due_at: string | null
          created_by: string | null
          completed_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          assignee_id: string
          title: string
          details?: string | null
          category?: string
          subject_id?: string | null
          priority?: string
          status?: string
          source?: string
          source_ref?: string | null
          link?: string | null
          remark?: string | null
          due_at?: string | null
          created_by?: string | null
          completed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          assignee_id?: string
          title?: string
          details?: string | null
          category?: string
          subject_id?: string | null
          priority?: string
          status?: string
          source?: string
          source_ref?: string | null
          link?: string | null
          remark?: string | null
          due_at?: string | null
          created_by?: string | null
          completed_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_tasks_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      subject_evaluators: {
        Row: {
          subject_id: string
          evaluator_id: string
          assigned_by: string | null
          created_at: string
        }
        Insert: {
          subject_id: string
          evaluator_id: string
          assigned_by?: string | null
          created_at?: string
        }
        Update: {
          subject_id?: string
          evaluator_id?: string
          assigned_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subject_evaluators_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subject_evaluators_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subject_evaluators_evaluator_id_fkey"
            columns: ["evaluator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      subject_outcomes: {
        Row: {
          id: string
          subject_id: string
          kind: string
          code: string
          description: string
          bloom_level: string | null
          order: number
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          subject_id: string
          kind: string
          code: string
          description: string
          bloom_level?: string | null
          order?: number
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          subject_id?: string
          kind?: string
          code?: string
          description?: string
          bloom_level?: string | null
          order?: number
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subject_outcomes_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subject_outcomes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      task_templates: {
        Row: {
          id: string
          title: string
          details: string | null
          category: string
          recurrence: string
          per_subject: boolean
          due_in_days: number
          link: string | null
          active: boolean
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          title: string
          details?: string | null
          category?: string
          recurrence?: string
          per_subject?: boolean
          due_in_days?: number
          link?: string | null
          active?: boolean
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          title?: string
          details?: string | null
          category?: string
          recurrence?: string
          per_subject?: boolean
          due_in_days?: number
          link?: string | null
          active?: boolean
          created_by?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      directory: {
        Row: {
          email: string | null
          full_name: string | null
          id: string | null
          mobile: string | null
          photo_url: string | null
          roles: Database["public"]["Enums"]["user_role"][] | null
        }
        Insert: {
          email?: never
          full_name?: string | null
          id?: string | null
          mobile?: never
          photo_url?: string | null
          roles?: Database["public"]["Enums"]["user_role"][] | null
        }
        Update: {
          email?: never
          full_name?: string | null
          id?: string | null
          mobile?: never
          photo_url?: string | null
          roles?: Database["public"]["Enums"]["user_role"][] | null
        }
        Relationships: []
      }
    }
    Functions: {
      append_exam_flag: {
        Args: { p_attempt_id: string; p_flag: Json }
        Returns: number
      }
      apply_re_evaluation: {
        Args: { p_evaluation_id: string }
        Returns: number
      }
      assign_mentor: {
        Args: { p_batch_id: string; p_student_id: string }
        Returns: string
      }
      decide_grace_marks: {
        Args: { p_id: string; p_approve: boolean; p_actor: string; p_note?: string }
        Returns: string
      }
      auto_grade_exam_attempt: {
        Args: { p_attempt_id: string }
        Returns: number
      }
      chapter_unlocked: {
        Args: { p_chapter_id: string; p_student_id?: string }
        Returns: boolean
      }
      chapters_unlocked: {
        Args: { p_subject_id: string }
        Returns: {
          chapter_id: string
          unlocked: boolean
        }[]
      }
      check_degree_eligibility: {
        Args: { p_enrolment_id: string }
        Returns: Json
      }
      claim_exam_submit: {
        Args: { p_attempt_id: string; p_reason: string; p_status: string }
        Returns: boolean
      }
      clone_curriculum: {
        Args: { p_from_program: string; p_to_program: string }
        Returns: number
      }
      compute_cgpa: { Args: { p_enrolment_id: string }; Returns: number }
      compute_internal_marks: {
        Args: { p_enrolment_id: string; p_subject_id: string }
        Returns: number
      }
      dropout_risk: { Args: { p_student_id: string }; Returns: Json }
      dropout_risk_many: {
        Args: { p_student_ids: string[] }
        Returns: {
          level: string
          reasons: Json
          score: number
          student_id: string
        }[]
      }
      enrol_from_application: {
        Args: { p_actor?: string; p_application_id: string }
        Returns: string
      }
      export_my_data: { Args: never; Returns: Json }
      generate_sessions: {
        Args: { p_batch_semester_id: string }
        Returns: number
      }
      grade_for: {
        Args: { p_percent: number; p_program_id: string }
        Returns: {
          grade: string
          points: number
        }[]
      }
      grade_quiz_attempt: { Args: { p_attempt_id: string }; Returns: Json }
      learner_velocity: {
        Args: { p_batch_id: string }
        Returns: {
          completed: number
          label: string
          median: number
          student_id: string
        }[]
      }
      log_activity: {
        Args: {
          p_action: string
          p_entity_id?: string
          p_entity_type?: string
          p_fp?: string
          p_ip?: string
          p_meta?: Json
          p_ua?: string
        }
        Returns: undefined
      }
      mentor_load: { Args: { p_mentor_id: string }; Returns: number }
      next_hall_ticket_no: { Args: { p_prefix: string }; Returns: string }
      next_invoice_no: { Args: never; Returns: string }
      next_receipt_no: { Args: never; Returns: string }
      pending_evaluations: {
        Args: { p_batch_semester_id: string }
        Returns: number
      }
      process_results: {
        Args: {
          p_actor?: string
          p_batch_semester_id: string
          p_publish?: boolean
        }
        Returns: number
      }
      prune_user_sessions: {
        Args: { p_keep: number; p_user_id: string }
        Returns: number
      }
      purge_expired_data: { Args: never; Returns: Json }
      run_promotion: {
        Args: { p_actor?: string; p_batch_semester_id: string }
        Returns: number
      }
      session_conflicts: {
        Args: {
          p_ends: string
          p_faculty_id?: string
          p_session_id: string
          p_starts: string
        }
        Returns: {
          detail: string
          kind: string
          other_session_id: string
        }[]
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      student_dashboard: { Args: never; Returns: Json }
      transition_application: {
        Args: {
          p_actor?: string
          p_application_id: string
          p_reason?: string
          p_to: Database["public"]["Enums"]["application_status"]
        }
        Returns: undefined
      }
      transition_enrolment: {
        Args: {
          p_actor?: string
          p_enrolment_id: string
          p_reason?: string
          p_to: Database["public"]["Enums"]["student_status"]
        }
        Returns: undefined
      }
      verify_certificate: { Args: { p_token: string }; Returns: Json }
    }
    Enums: {
      announcement_scope: "global" | "program" | "batch" | "subject"
      application_status:
        | "DRAFT"
        | "APPLICANT"
        | "VERIFIED"
        | "SHORTLISTED"
        | "FEE_PAID"
        | "ENROLLED"
        | "REJECTED"
        | "WITHDRAWN"
      certificate_type:
        | "marksheet"
        | "provisional"
        | "degree"
        | "id_card"
        | "hall_ticket"
        | "receipt"
      content_type:
        | "video"
        | "pdf"
        | "doc"
        | "ppt"
        | "audio"
        | "scorm"
        | "xapi"
        | "link"
        | "reading"
      exam_type: "term_end" | "backlog" | "supplementary"
      notification_channel: "dashboard" | "email" | "sms" | "push"
      question_type:
        | "mcq"
        | "true_false"
        | "match"
        | "short"
        | "long"
        | "file_upload"
      result_status: "pass" | "fail" | "absent" | "pending" | "withheld"
      session_provider: "teams" | "meet" | "zoom" | "custom"
      student_status:
        | "ENROLLED"
        | "ACTIVE"
        | "EXAM_REGISTERED"
        | "RESULT_DECLARED"
        | "PROMOTED"
        | "BACKLOG"
        | "DEGREE_ELIGIBLE"
        | "GRADUATED"
        | "ALUMNI"
        | "SUSPENDED"
        | "WITHDRAWN"
      subject_type: "core" | "elective" | "project"
      user_role:
        | "super_admin"
        | "admin"
        | "faculty"
        | "mentor"
        | "evaluator"
        | "proctor"
        | "student"
        | "applicant"
        | "helpdesk"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      announcement_scope: ["global", "program", "batch", "subject"],
      application_status: [
        "DRAFT",
        "APPLICANT",
        "VERIFIED",
        "SHORTLISTED",
        "FEE_PAID",
        "ENROLLED",
        "REJECTED",
        "WITHDRAWN",
      ],
      certificate_type: [
        "marksheet",
        "provisional",
        "degree",
        "id_card",
        "hall_ticket",
        "receipt",
      ],
      content_type: [
        "video",
        "pdf",
        "doc",
        "ppt",
        "audio",
        "scorm",
        "xapi",
        "link",
        "reading",
      ],
      exam_type: ["term_end", "backlog", "supplementary"],
      notification_channel: ["dashboard", "email", "sms", "push"],
      question_type: [
        "mcq",
        "true_false",
        "match",
        "short",
        "long",
        "file_upload",
      ],
      result_status: ["pass", "fail", "absent", "pending", "withheld"],
      session_provider: ["teams", "meet", "zoom", "custom"],
      student_status: [
        "ENROLLED",
        "ACTIVE",
        "EXAM_REGISTERED",
        "RESULT_DECLARED",
        "PROMOTED",
        "BACKLOG",
        "DEGREE_ELIGIBLE",
        "GRADUATED",
        "ALUMNI",
        "SUSPENDED",
        "WITHDRAWN",
      ],
      subject_type: ["core", "elective", "project"],
      user_role: [
        "super_admin",
        "admin",
        "faculty",
        "mentor",
        "evaluator",
        "proctor",
        "student",
        "applicant",
        "helpdesk",
      ],
    },
  },
} as const
