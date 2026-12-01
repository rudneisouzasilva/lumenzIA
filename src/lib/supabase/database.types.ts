export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          action: string;
          admin_id: string | null;
          clinic_id: string | null;
          created_at: string;
          details: string;
          id: number;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          admin_id?: string | null;
          clinic_id?: string | null;
          created_at?: string;
          details?: string;
          id?: never;
        };
        Update: {
          action?: string;
          admin_id?: string | null;
          clinic_id?: string | null;
          created_at?: string;
          details?: string;
          id?: never;
        };
        Relationships: [
          {
            foreignKeyName: "admin_audit_log_admin_id_fkey";
            columns: ["admin_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "admin_audit_log_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_insights: {
        Row: {
          clinic_id: string;
          content: Json | null;
          created_at: string;
          created_by: string | null;
          id: number;
          model: string;
          month: string;
          period_from: string;
          period_to: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          content?: Json | null;
          created_at?: string;
          created_by?: string | null;
          id?: never;
          model?: string;
          month: string;
          period_from: string;
          period_to: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          clinic_id?: string;
          content?: Json | null;
          created_at?: string;
          created_by?: string | null;
          id?: never;
          model?: string;
          month?: string;
          period_from?: string;
          period_to?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_insights_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ai_insights_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_questions: {
        Row: {
          clinic_id: string;
          id: string;
          question: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          id?: string;
          question: string;
          sort_order?: number;
        };
        Update: {
          clinic_id?: string;
          id?: string;
          question?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "ai_questions_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      appointment_log: {
        Row: {
          appointment_id: number | null;
          booked_at: string;
          clinic_id: string;
          contact_id: string | null;
          conversation_id: number | null;
          id: number;
          procedure_name: string;
          professional_name: string;
          source: string;
          starts_at: string;
          status: Database["public"]["Enums"]["appointment_status"];
          updated_at: string;
          attendance: string | null;
          feedback_score: number | null;
        };
        ComputedFields: never;
        Insert: {
          appointment_id?: number | null;
          booked_at: string;
          clinic_id: string;
          contact_id?: string | null;
          conversation_id?: number | null;
          id?: never;
          procedure_name?: string;
          professional_name?: string;
          source: string;
          starts_at: string;
          status: Database["public"]["Enums"]["appointment_status"];
          updated_at?: string;
          attendance?: string | null;
          feedback_score?: number | null;
        };
        Update: {
          appointment_id?: number | null;
          booked_at?: string;
          clinic_id?: string;
          contact_id?: string | null;
          conversation_id?: number | null;
          id?: never;
          procedure_name?: string;
          professional_name?: string;
          source?: string;
          starts_at?: string;
          status?: Database["public"]["Enums"]["appointment_status"];
          updated_at?: string;
          attendance?: string | null;
          feedback_score?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "appointment_log_appointment_id_fkey";
            columns: ["appointment_id"];
            isOneToOne: true;
            referencedRelation: "appointments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointment_log_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointment_log_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointment_log_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      appointments: {
        Row: {
          clinic_id: string;
          contact_id: string | null;
          contact_phone: string;
          conversation_id: number | null;
          created_at: string;
          ends_at: string;
          for_other: boolean;
          external_ref: string | null;
          id: number;
          patient_name: string;
          patient_data: Json;
          procedure_name: string;
          professional_name: string;
          reminder_sent_at: string | null;
          source: string;
          starts_at: string;
          status: Database["public"]["Enums"]["appointment_status"];
          attendance: string | null;
          attendance_marked_at: string | null;
          feedback_requested_at: string | null;
          feedback_score: number | null;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          contact_id?: string | null;
          contact_phone: string;
          conversation_id?: number | null;
          created_at?: string;
          ends_at: string;
          for_other?: boolean;
          external_ref?: string | null;
          id?: never;
          patient_name?: string;
          patient_data?: Json;
          procedure_name?: string;
          professional_name?: string;
          reminder_sent_at?: string | null;
          source?: string;
          starts_at: string;
          status?: Database["public"]["Enums"]["appointment_status"];
          attendance?: string | null;
          attendance_marked_at?: string | null;
          feedback_requested_at?: string | null;
          feedback_score?: number | null;
        };
        Update: {
          clinic_id?: string;
          contact_id?: string | null;
          contact_phone?: string;
          conversation_id?: number | null;
          created_at?: string;
          ends_at?: string;
          for_other?: boolean;
          external_ref?: string | null;
          id?: never;
          patient_name?: string;
          patient_data?: Json;
          procedure_name?: string;
          professional_name?: string;
          reminder_sent_at?: string | null;
          source?: string;
          starts_at?: string;
          status?: Database["public"]["Enums"]["appointment_status"];
          attendance?: string | null;
          attendance_marked_at?: string | null;
          feedback_requested_at?: string | null;
          feedback_score?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "appointments_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appointments_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      clinic_invites: {
        Row: {
          accepted_at: string | null;
          accepted_by: string | null;
          clinic_id: string;
          created_at: string;
          created_by: string | null;
          email: string;
          expires_at: string;
          full_name: string;
          id: string;
          permissions: string[];
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          clinic_id: string;
          created_at?: string;
          created_by?: string | null;
          email: string;
          expires_at?: string;
          full_name: string;
          id?: string;
          permissions?: string[];
          token_hash: string;
        };
        Update: {
          accepted_at?: string | null;
          accepted_by?: string | null;
          clinic_id?: string;
          created_at?: string;
          created_by?: string | null;
          email?: string;
          expires_at?: string;
          full_name?: string;
          id?: string;
          permissions?: string[];
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clinic_invites_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      clinic_admin_notes: {
        Row: {
          clinic_id: string;
          note: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          note?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          clinic_id?: string;
          note?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "clinic_admin_notes_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: true;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      clinic_closures: {
        Row: {
          clinic_id: string;
          created_at: string;
          ends_on: string;
          id: string;
          note: string;
          starts_on: string;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          created_at?: string;
          ends_on: string;
          id?: string;
          note?: string;
          starts_on: string;
        };
        Update: {
          clinic_id?: string;
          created_at?: string;
          ends_on?: string;
          id?: string;
          note?: string;
          starts_on?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clinic_closures_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      clinic_links: {
        Row: {
          clinic_id: string;
          created_at: string;
          description: string;
          id: string;
          name: string;
          sort_order: number;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          created_at?: string;
          description?: string;
          id?: string;
          name: string;
          sort_order?: number;
          url: string;
        };
        Update: {
          clinic_id?: string;
          created_at?: string;
          description?: string;
          id?: string;
          name?: string;
          sort_order?: number;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clinic_links_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      clinic_members: {
        Row: {
          clinic_id: string;
          created_at: string;
          last_seen_at: string | null;
          permissions: string[] | null;
          role: Database["public"]["Enums"]["member_role"];
          user_id: string;
          weekly_summary: boolean;
          weekly_summary_sent_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          created_at?: string;
          last_seen_at?: string | null;
          permissions?: string[] | null;
          role?: Database["public"]["Enums"]["member_role"];
          user_id: string;
          weekly_summary?: boolean;
          weekly_summary_sent_at?: string | null;
        };
        Update: {
          clinic_id?: string;
          created_at?: string;
          last_seen_at?: string | null;
          permissions?: string[] | null;
          role?: Database["public"]["Enums"]["member_role"];
          user_id?: string;
          weekly_summary?: boolean;
          weekly_summary_sent_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "clinic_members_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clinic_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      clinic_secrets: {
        Row: {
          agenda_api_key_secret_id: string | null;
          clinic_id: string;
          updated_at: string;
          whatsapp_pin_secret_id: string | null;
          whatsapp_app_secret_secret_id: string | null;
          whatsapp_token_secret_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          agenda_api_key_secret_id?: string | null;
          clinic_id: string;
          updated_at?: string;
          whatsapp_pin_secret_id?: string | null;
          whatsapp_app_secret_secret_id?: string | null;
          whatsapp_token_secret_id?: string | null;
        };
        Update: {
          agenda_api_key_secret_id?: string | null;
          clinic_id?: string;
          updated_at?: string;
          whatsapp_pin_secret_id?: string | null;
          whatsapp_app_secret_secret_id?: string | null;
          whatsapp_token_secret_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "clinic_secrets_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: true;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      clinica_experts_accounts: {
        Row: {
          api_key_secret_id: string | null;
          clinic_id: string;
          connected_at: string;
          connected_by: string | null;
          last_error: string | null;
          last_webhook_at: string | null;
          status: string;
          updated_at: string;
          webhook_token: string;
        };
        ComputedFields: never;
        Insert: {
          api_key_secret_id?: string | null;
          clinic_id: string;
          connected_at?: string;
          connected_by?: string | null;
          last_error?: string | null;
          last_webhook_at?: string | null;
          status?: string;
          updated_at?: string;
          webhook_token?: string;
        };
        Update: {
          api_key_secret_id?: string | null;
          clinic_id?: string;
          connected_at?: string;
          connected_by?: string | null;
          last_error?: string | null;
          last_webhook_at?: string | null;
          status?: string;
          updated_at?: string;
          webhook_token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clinica_experts_accounts_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: true;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "clinica_experts_accounts_connected_by_fkey";
            columns: ["connected_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      clinics: {
        Row: {
          link_limit: number;
          photo_limit: number;
          video_limit: number;
          assistant_name: string;
          behavior_rules: string;
          booking_fields: Json;
          business_info: string;
          conversation_timeout_hours: number | null;
          created_at: string;
          evaluation_validity_days: number | null;
          extra_closed_dates: string;
          followup_abandoned_days: number | null;
          followup_concluded_days: number | null;
          followup_max_attempts: number;
          id: string;
          is_active: boolean;
          instagram_ai_active: boolean;
          is_internal: boolean;
          pending_coupon_id: string | null;
          pending_coupon_at: string | null;
          name: string;
          past_conversations: string;
          reminder_by_email: boolean;
          reminder_template_name: string | null;
          require_evaluation: boolean;
          staff_alert_channels: string[];
          staff_alert_email: string | null;
          staff_alert_template_name: string | null;
          staff_last_inbound: Json;
          staff_phone_numbers: string[];
          test_monthly_limit: number;
          template_language: string;
          tone: string;
          updated_at: string;
          whatsapp_coexistence: boolean;
          whatsapp_connected_at: string | null;
          whatsapp_display_phone: string | null;
          whatsapp_history_messages: number;
          whatsapp_history_progress: number;
          whatsapp_history_status: string;
          whatsapp_ai_active: boolean;
          whatsapp_phone_number_id: string | null;
          whatsapp_verified_name: string | null;
          whatsapp_waba_id: string | null;
          work_days: number[];
          work_hours_end: string | null;
          work_hours_start: string | null;
          works_on_holidays: boolean;
          feedback_enabled: boolean;
          google_review_url: string;
          birthday_enabled: boolean;
          birthday_message: string;
        };
        ComputedFields: never;
        Insert: {
          link_limit?: number;
          photo_limit?: number;
          video_limit?: number;
          assistant_name?: string;
          behavior_rules?: string;
          booking_fields?: Json;
          business_info?: string;
          conversation_timeout_hours?: number | null;
          created_at?: string;
          evaluation_validity_days?: number | null;
          extra_closed_dates?: string;
          followup_abandoned_days?: number | null;
          followup_concluded_days?: number | null;
          followup_max_attempts?: number;
          id?: string;
          is_active?: boolean;
          instagram_ai_active?: boolean;
          is_internal?: boolean;
          pending_coupon_id?: string | null;
          pending_coupon_at?: string | null;
          name: string;
          past_conversations?: string;
          reminder_by_email?: boolean;
          reminder_template_name?: string | null;
          require_evaluation?: boolean;
          staff_alert_channels?: string[];
          staff_alert_email?: string | null;
          staff_alert_template_name?: string | null;
          staff_last_inbound?: Json;
          staff_phone_numbers?: string[];
          test_monthly_limit?: number;
          template_language?: string;
          tone?: string;
          updated_at?: string;
          whatsapp_coexistence?: boolean;
          whatsapp_connected_at?: string | null;
          whatsapp_display_phone?: string | null;
          whatsapp_history_messages?: number;
          whatsapp_history_progress?: number;
          whatsapp_history_status?: string;
          whatsapp_ai_active?: boolean;
          whatsapp_phone_number_id?: string | null;
          whatsapp_verified_name?: string | null;
          whatsapp_waba_id?: string | null;
          work_days?: number[];
          work_hours_end?: string | null;
          work_hours_start?: string | null;
          works_on_holidays?: boolean;
          feedback_enabled?: boolean;
          google_review_url?: string;
          birthday_enabled?: boolean;
          birthday_message?: string;
        };
        Update: {
          link_limit?: number;
          photo_limit?: number;
          video_limit?: number;
          assistant_name?: string;
          behavior_rules?: string;
          booking_fields?: Json;
          business_info?: string;
          conversation_timeout_hours?: number | null;
          created_at?: string;
          evaluation_validity_days?: number | null;
          extra_closed_dates?: string;
          followup_abandoned_days?: number | null;
          followup_concluded_days?: number | null;
          followup_max_attempts?: number;
          id?: string;
          is_active?: boolean;
          instagram_ai_active?: boolean;
          is_internal?: boolean;
          pending_coupon_id?: string | null;
          pending_coupon_at?: string | null;
          name?: string;
          past_conversations?: string;
          reminder_by_email?: boolean;
          reminder_template_name?: string | null;
          require_evaluation?: boolean;
          staff_alert_channels?: string[];
          staff_alert_email?: string | null;
          staff_alert_template_name?: string | null;
          staff_last_inbound?: Json;
          staff_phone_numbers?: string[];
          test_monthly_limit?: number;
          template_language?: string;
          tone?: string;
          updated_at?: string;
          whatsapp_coexistence?: boolean;
          whatsapp_connected_at?: string | null;
          whatsapp_display_phone?: string | null;
          whatsapp_history_messages?: number;
          whatsapp_history_progress?: number;
          whatsapp_history_status?: string;
          whatsapp_ai_active?: boolean;
          whatsapp_phone_number_id?: string | null;
          whatsapp_verified_name?: string | null;
          whatsapp_waba_id?: string | null;
          work_days?: number[];
          work_hours_end?: string | null;
          work_hours_start?: string | null;
          works_on_holidays?: boolean;
          feedback_enabled?: boolean;
          google_review_url?: string;
          birthday_enabled?: boolean;
          birthday_message?: string;
        };
        Relationships: [];
      };
      contact_reasons: {
        Row: {
          clinic_id: string;
          description: string;
          id: string;
          name: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          description?: string;
          id?: string;
          name: string;
          sort_order?: number;
        };
        Update: {
          clinic_id?: string;
          description?: string;
          id?: string;
          name?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "contact_reasons_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      contact_stage_history: {
        Row: {
          automatic: boolean;
          changed_at: string;
          changed_by: string | null;
          clinic_id: string;
          contact_id: string;
          from_stage_id: string | null;
          id: number;
          to_stage_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          automatic?: boolean;
          changed_at?: string;
          changed_by?: string | null;
          clinic_id: string;
          contact_id: string;
          from_stage_id?: string | null;
          id?: never;
          to_stage_id?: string | null;
        };
        Update: {
          automatic?: boolean;
          changed_at?: string;
          changed_by?: string | null;
          clinic_id?: string;
          contact_id?: string;
          from_stage_id?: string | null;
          id?: never;
          to_stage_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "contact_stage_history_changed_by_fkey";
            columns: ["changed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contact_stage_history_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contact_stage_history_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contact_stage_history_from_stage_id_fkey";
            columns: ["from_stage_id"];
            isOneToOne: false;
            referencedRelation: "pipeline_stages";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contact_stage_history_to_stage_id_fkey";
            columns: ["to_stage_id"];
            isOneToOne: false;
            referencedRelation: "pipeline_stages";
            referencedColumns: ["id"];
          },
        ];
      };
      contacts: {
        Row: {
          clinic_id: string;
          created_at: string;
          estimated_value_cents: number | null;
          first_contact_at: string;
          id: string;
          imported_at: string | null;
          instagram_id: string | null;
          instagram_username: string;
          last_contact_at: string;
          lost_reason_id: string | null;
          name: string;
          notes: string;
          opted_out_at: string | null;
          owner_id: string | null;
          patient_data: Json;
          phone: string | null;
          stage_changed_at: string | null;
          stage_id: string | null;
          updated_at: string;
          whatsapp_name: string;
          birthday_sent_year: number | null;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          created_at?: string;
          estimated_value_cents?: number | null;
          first_contact_at?: string;
          id?: string;
          imported_at?: string | null;
          instagram_id?: string | null;
          instagram_username?: string;
          last_contact_at?: string;
          lost_reason_id?: string | null;
          name?: string;
          notes?: string;
          opted_out_at?: string | null;
          owner_id?: string | null;
          patient_data?: Json;
          phone?: string | null;
          stage_changed_at?: string | null;
          stage_id?: string | null;
          updated_at?: string;
          whatsapp_name?: string;
          birthday_sent_year?: number | null;
        };
        Update: {
          clinic_id?: string;
          created_at?: string;
          estimated_value_cents?: number | null;
          first_contact_at?: string;
          id?: string;
          imported_at?: string | null;
          instagram_id?: string | null;
          instagram_username?: string;
          last_contact_at?: string;
          lost_reason_id?: string | null;
          name?: string;
          notes?: string;
          opted_out_at?: string | null;
          owner_id?: string | null;
          patient_data?: Json;
          phone?: string | null;
          stage_changed_at?: string | null;
          stage_id?: string | null;
          updated_at?: string;
          whatsapp_name?: string;
          birthday_sent_year?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "contacts_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contacts_lost_reason_id_fkey";
            columns: ["lost_reason_id"];
            isOneToOne: false;
            referencedRelation: "lost_reasons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contacts_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contacts_stage_id_fkey";
            columns: ["stage_id"];
            isOneToOne: false;
            referencedRelation: "pipeline_stages";
            referencedColumns: ["id"];
          },
        ];
      };
      conversations: {
        Row: {
          attendance_state: Database["public"]["Enums"]["attendance_state"];
          channel: string;
          clinic_id: string;
          close_requested_at: string | null;
          closed_at: string | null;
          contact_id: string | null;
          contact_phone: string;
          contact_reason_id: string | null;
          follow_up_id: number | null;
          id: number;
          imported: boolean;
          last_message_at: string;
          needs_classification: boolean;
          needs_human_at: string | null;
          started_at: string;
          status: Database["public"]["Enums"]["conversation_status"];
          summary: string | null;
        };
        ComputedFields: never;
        Insert: {
          attendance_state?: Database["public"]["Enums"]["attendance_state"];
          channel?: string;
          clinic_id: string;
          close_requested_at?: string | null;
          closed_at?: string | null;
          contact_id?: string | null;
          contact_phone: string;
          contact_reason_id?: string | null;
          follow_up_id?: number | null;
          id?: never;
          imported?: boolean;
          last_message_at?: string;
          needs_classification?: boolean;
          needs_human_at?: string | null;
          started_at?: string;
          status?: Database["public"]["Enums"]["conversation_status"];
          summary?: string | null;
        };
        Update: {
          attendance_state?: Database["public"]["Enums"]["attendance_state"];
          channel?: string;
          clinic_id?: string;
          close_requested_at?: string | null;
          closed_at?: string | null;
          contact_id?: string | null;
          contact_phone?: string;
          contact_reason_id?: string | null;
          follow_up_id?: number | null;
          id?: never;
          imported?: boolean;
          last_message_at?: string;
          needs_classification?: boolean;
          needs_human_at?: string | null;
          started_at?: string;
          status?: Database["public"]["Enums"]["conversation_status"];
          summary?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "conversations_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversations_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversations_contact_reason_id_fkey";
            columns: ["contact_reason_id"];
            isOneToOne: false;
            referencedRelation: "contact_reasons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversations_follow_up_id_fkey";
            columns: ["follow_up_id"];
            isOneToOne: false;
            referencedRelation: "follow_ups";
            referencedColumns: ["id"];
          },
        ];
      };
      faqs: {
        Row: {
          answer: string;
          clinic_id: string;
          id: string;
          question: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          answer: string;
          clinic_id: string;
          id?: string;
          question: string;
          sort_order?: number;
        };
        Update: {
          answer?: string;
          clinic_id?: string;
          id?: string;
          question?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "faqs_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      follow_ups: {
        Row: {
          attempt: number;
          cancel_reason: string | null;
          checked_at: string | null;
          clinic_id: string;
          contact_id: string;
          conversation_id: number | null;
          created_at: string;
          created_by: string | null;
          due_at: string;
          failures: number;
          id: number;
          last_error: string | null;
          note: string;
          reason: string;
          responded_at: string | null;
          sent_at: string | null;
          sent_conversation_id: number | null;
          source: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempt?: number;
          cancel_reason?: string | null;
          checked_at?: string | null;
          clinic_id: string;
          contact_id: string;
          conversation_id?: number | null;
          created_at?: string;
          created_by?: string | null;
          due_at: string;
          failures?: number;
          id?: never;
          last_error?: string | null;
          note?: string;
          reason?: string;
          responded_at?: string | null;
          sent_at?: string | null;
          sent_conversation_id?: number | null;
          source: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          attempt?: number;
          cancel_reason?: string | null;
          checked_at?: string | null;
          clinic_id?: string;
          contact_id?: string;
          conversation_id?: number | null;
          created_at?: string;
          created_by?: string | null;
          due_at?: string;
          failures?: number;
          id?: never;
          last_error?: string | null;
          note?: string;
          reason?: string;
          responded_at?: string | null;
          sent_at?: string | null;
          sent_conversation_id?: number | null;
          source?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "follow_ups_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "follow_ups_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: true;
            referencedRelation: "contacts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "follow_ups_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "follow_ups_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "follow_ups_sent_conversation_id_fkey";
            columns: ["sent_conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      google_accounts: {
        Row: {
          clinic_id: string;
          connected_by: string | null;
          created_at: string;
          email: string;
          id: string;
          last_error: string | null;
          refresh_token_secret_id: string | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          connected_by?: string | null;
          created_at?: string;
          email: string;
          id?: string;
          last_error?: string | null;
          refresh_token_secret_id?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          clinic_id?: string;
          connected_by?: string | null;
          created_at?: string;
          email?: string;
          id?: string;
          last_error?: string | null;
          refresh_token_secret_id?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "google_accounts_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "google_accounts_connected_by_fkey";
            columns: ["connected_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      images: {
        Row: {
          album: string;
          clinic_id: string;
          created_at: string;
          description: string;
          id: string;
          kind: string;
          original_name: string;
          storage_path: string;
        };
        ComputedFields: never;
        Insert: {
          album?: string;
          clinic_id: string;
          created_at?: string;
          description: string;
          id?: string;
          kind?: string;
          original_name?: string;
          storage_path: string;
        };
        Update: {
          album?: string;
          clinic_id?: string;
          created_at?: string;
          description?: string;
          id?: string;
          kind?: string;
          original_name?: string;
          storage_path?: string;
        };
        Relationships: [
          {
            foreignKeyName: "images_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      instagram_accounts: {
        Row: {
          clinic_id: string;
          connected_at: string;
          connected_by: string | null;
          ig_user_id: string;
          last_error: string | null;
          name: string;
          reply_comments: boolean;
          status: string;
          token_expires_at: string | null;
          token_refreshed_at: string;
          token_secret_id: string | null;
          updated_at: string;
          username: string;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          connected_at?: string;
          connected_by?: string | null;
          ig_user_id: string;
          last_error?: string | null;
          name?: string;
          reply_comments?: boolean;
          status?: string;
          token_expires_at?: string | null;
          token_refreshed_at?: string;
          token_secret_id?: string | null;
          updated_at?: string;
          username?: string;
        };
        Update: {
          clinic_id?: string;
          connected_at?: string;
          connected_by?: string | null;
          ig_user_id?: string;
          last_error?: string | null;
          name?: string;
          reply_comments?: boolean;
          status?: string;
          token_expires_at?: string | null;
          token_refreshed_at?: string;
          token_secret_id?: string | null;
          updated_at?: string;
          username?: string;
        };
        Relationships: [
          {
            foreignKeyName: "instagram_accounts_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: true;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "instagram_accounts_connected_by_fkey";
            columns: ["connected_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      integrations: {
        Row: {
          actions_config: Json | null;
          clinic_id: string;
          enabled: boolean;
          google_account_id: string | null;
          google_calendar_id: string | null;
          ce_professional_name: string;
          ce_professional_uuid: string | null;
          google_calendar_name: string;
          mode: Database["public"]["Enums"]["integration_mode"];
          provider_name: string;
          reminder_hours_before: number;
          updated_at: string;
          webhook_url: string | null;
        };
        ComputedFields: never;
        Insert: {
          actions_config?: Json | null;
          clinic_id: string;
          enabled?: boolean;
          google_account_id?: string | null;
          google_calendar_id?: string | null;
          ce_professional_name?: string;
          ce_professional_uuid?: string | null;
          google_calendar_name?: string;
          mode?: Database["public"]["Enums"]["integration_mode"];
          provider_name?: string;
          reminder_hours_before?: number;
          updated_at?: string;
          webhook_url?: string | null;
        };
        Update: {
          actions_config?: Json | null;
          clinic_id?: string;
          enabled?: boolean;
          google_account_id?: string | null;
          google_calendar_id?: string | null;
          ce_professional_name?: string;
          ce_professional_uuid?: string | null;
          google_calendar_name?: string;
          mode?: Database["public"]["Enums"]["integration_mode"];
          provider_name?: string;
          reminder_hours_before?: number;
          updated_at?: string;
          webhook_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "integrations_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: true;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "integrations_google_account_id_fkey";
            columns: ["google_account_id"];
            isOneToOne: false;
            referencedRelation: "google_accounts";
            referencedColumns: ["id"];
          },
        ];
      };
      lost_reasons: {
        Row: {
          clinic_id: string;
          created_at: string;
          id: string;
          name: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          created_at?: string;
          id?: string;
          name: string;
          sort_order?: number;
        };
        Update: {
          clinic_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "lost_reasons_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      message_templates: {
        Row: {
          body: string;
          category: string;
          clinic_id: string;
          created_at: string;
          example: NonNullable<Json>;
          footer: string;
          id: string;
          language: string;
          last_error: string | null;
          meta_template_id: string | null;
          name: string;
          purpose: string;
          rejected_reason: string | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          category: string;
          clinic_id: string;
          created_at?: string;
          example?: NonNullable<Json>;
          footer?: string;
          id?: string;
          language?: string;
          last_error?: string | null;
          meta_template_id?: string | null;
          name: string;
          purpose?: string;
          rejected_reason?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          body?: string;
          category?: string;
          clinic_id?: string;
          created_at?: string;
          example?: NonNullable<Json>;
          footer?: string;
          id?: string;
          language?: string;
          last_error?: string | null;
          meta_template_id?: string | null;
          name?: string;
          purpose?: string;
          rejected_reason?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "message_templates_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      messages: {
        Row: {
          clinic_id: string;
          contact_phone: string;
          content: string;
          conversation_id: number;
          created_at: string;
          id: number;
          origin: string;
          role: Database["public"]["Enums"]["message_role"];
          sent_by: string | null;
          sent_image_id: string | null;
          wa_message_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          contact_phone: string;
          content: string;
          conversation_id: number;
          created_at?: string;
          id?: never;
          origin?: string;
          role: Database["public"]["Enums"]["message_role"];
          sent_by?: string | null;
          sent_image_id?: string | null;
          wa_message_id?: string | null;
        };
        Update: {
          clinic_id?: string;
          contact_phone?: string;
          content?: string;
          conversation_id?: number;
          created_at?: string;
          id?: never;
          origin?: string;
          role?: Database["public"]["Enums"]["message_role"];
          sent_by?: string | null;
          sent_image_id?: string | null;
          wa_message_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "messages_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_sent_by_fkey";
            columns: ["sent_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "messages_sent_image_id_fkey";
            columns: ["sent_image_id"];
            isOneToOne: false;
            referencedRelation: "images";
            referencedColumns: ["id"];
          },
        ];
      };
      payments: {
        Row: {
          amount_cents: number;
          created_at: string;
          id: string;
          provider_payment_id: string | null;
          status: Database["public"]["Enums"]["payment_status"];
          subscription_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          created_at?: string;
          id?: string;
          provider_payment_id?: string | null;
          status: Database["public"]["Enums"]["payment_status"];
          subscription_id: string;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          id?: string;
          provider_payment_id?: string | null;
          status?: Database["public"]["Enums"]["payment_status"];
          subscription_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      pipeline_stages: {
        Row: {
          auto_rule: string | null;
          clinic_id: string;
          color: string;
          created_at: string;
          id: string;
          kind: string;
          name: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          auto_rule?: string | null;
          clinic_id: string;
          color?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          name: string;
          sort_order?: number;
        };
        Update: {
          auto_rule?: string | null;
          clinic_id?: string;
          color?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          name?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pipeline_stages_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      plans: {
        Row: {
          active: boolean;
          code: string;
          description: string;
          features: NonNullable<Json>;
          highlight: boolean;
          id: number;
          message_quota: number;
          name: string;
          price_cents: number;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          description?: string;
          features?: NonNullable<Json>;
          highlight?: boolean;
          id?: never;
          message_quota: number;
          name: string;
          price_cents: number;
          sort_order?: number;
        };
        Update: {
          active?: boolean;
          code?: string;
          description?: string;
          features?: NonNullable<Json>;
          highlight?: boolean;
          id?: never;
          message_quota?: number;
          name?: string;
          price_cents?: number;
          sort_order?: number;
        };
        Relationships: [];
      };
      professionals: {
        Row: {
          clinic_id: string;
          google_account_id: string | null;
          google_calendar_id: string | null;
          ce_professional_name: string;
          ce_professional_uuid: string | null;
          google_calendar_name: string;
          id: string;
          name: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          google_account_id?: string | null;
          google_calendar_id?: string | null;
          ce_professional_name?: string;
          ce_professional_uuid?: string | null;
          google_calendar_name?: string;
          id?: string;
          name: string;
          sort_order?: number;
        };
        Update: {
          clinic_id?: string;
          google_account_id?: string | null;
          google_calendar_id?: string | null;
          ce_professional_name?: string;
          ce_professional_uuid?: string | null;
          google_calendar_name?: string;
          id?: string;
          name?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "professionals_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "professionals_google_account_id_fkey";
            columns: ["google_account_id"];
            isOneToOne: false;
            referencedRelation: "google_accounts";
            referencedColumns: ["id"];
          },
        ];
      };
      seller_limits: {
        Row: {
          user_id: string;
          max_percent: number;
          max_months: number;
          max_grant_days: number;
          max_active_coupons: number;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          user_id: string;
          max_percent?: number;
          max_months?: number;
          max_grant_days?: number;
          max_active_coupons?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          user_id?: string;
          max_percent?: number;
          max_months?: number;
          max_grant_days?: number;
          max_active_coupons?: number;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      coupons: {
        Row: {
          id: string;
          code: string;
          kind: string;
          grant_days: number | null;
          grant_plan_id: number | null;
          percent_off: number | null;
          months: number | null;
          plan_codes: string[] | null;
          expires_at: string | null;
          max_uses: number | null;
          uses: number;
          status: string;
          note: string;
          created_by: string | null;
          created_at: string;
          decided_by: string | null;
          decided_at: string | null;
        };
        Insert: {
          id?: string;
          code: string;
          kind: string;
          grant_days?: number | null;
          grant_plan_id?: number | null;
          percent_off?: number | null;
          months?: number | null;
          plan_codes?: string[] | null;
          expires_at?: string | null;
          max_uses?: number | null;
          uses?: number;
          status?: string;
          note?: string;
          created_by?: string | null;
          created_at?: string;
          decided_by?: string | null;
          decided_at?: string | null;
        };
        Update: {
          id?: string;
          code?: string;
          kind?: string;
          grant_days?: number | null;
          grant_plan_id?: number | null;
          percent_off?: number | null;
          months?: number | null;
          plan_codes?: string[] | null;
          expires_at?: string | null;
          max_uses?: number | null;
          uses?: number;
          status?: string;
          note?: string;
          created_by?: string | null;
          created_at?: string;
          decided_by?: string | null;
          decided_at?: string | null;
        };
        Relationships: [];
      };
      price_changes: {
        Row: {
          id: string;
          plan_id: number;
          old_price_cents: number;
          new_price_cents: number;
          effective_at: string;
          status: string;
          created_by: string | null;
          created_at: string;
          applied_at: string | null;
          cancelled_at: string | null;
        };
        Insert: {
          id?: string;
          plan_id: number;
          old_price_cents: number;
          new_price_cents: number;
          effective_at: string;
          status?: string;
          created_by?: string | null;
          created_at?: string;
          applied_at?: string | null;
          cancelled_at?: string | null;
        };
        Update: {
          id?: string;
          plan_id?: number;
          old_price_cents?: number;
          new_price_cents?: number;
          effective_at?: string;
          status?: string;
          created_by?: string | null;
          created_at?: string;
          applied_at?: string | null;
          cancelled_at?: string | null;
        };
        Relationships: [];
      };
      price_change_notices: {
        Row: {
          price_change_id: string;
          subscription_id: string;
          stage: string;
          done_at: string;
        };
        Insert: {
          price_change_id: string;
          subscription_id: string;
          stage: string;
          done_at?: string;
        };
        Update: {
          price_change_id?: string;
          subscription_id?: string;
          stage?: string;
          done_at?: string;
        };
        Relationships: [];
      };
      coupon_redemptions: {
        Row: {
          id: string;
          coupon_id: string;
          clinic_id: string;
          created_at: string;
          used_at: string | null;
        };
        Insert: {
          id?: string;
          coupon_id: string;
          clinic_id: string;
          created_at?: string;
          used_at?: string | null;
        };
        Update: {
          id?: string;
          coupon_id?: string;
          clinic_id?: string;
          created_at?: string;
          used_at?: string | null;
        };
        Relationships: [];
      };
      discounts: {
        Row: {
          id: string;
          clinic_id: string;
          kind: string;
          percent: number | null;
          months: number | null;
          days: number | null;
          plan_id: number | null;
          note: string;
          status: string;
          error: string | null;
          requested_by: string | null;
          decided_by: string | null;
          decided_at: string | null;
          applied_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          clinic_id: string;
          kind: string;
          percent?: number | null;
          months?: number | null;
          days?: number | null;
          plan_id?: number | null;
          note?: string;
          status?: string;
          error?: string | null;
          requested_by?: string | null;
          decided_by?: string | null;
          decided_at?: string | null;
          applied_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          clinic_id?: string;
          kind?: string;
          percent?: number | null;
          months?: number | null;
          days?: number | null;
          plan_id?: number | null;
          note?: string;
          status?: string;
          error?: string | null;
          requested_by?: string | null;
          decided_by?: string | null;
          decided_at?: string | null;
          applied_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      sales_followups: {
        Row: {
          assigned_to: string | null;
          clinic_id: string;
          next_contact_on: string | null;
          note: string;
          sold_at: string | null;
          sold_by: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          assigned_to?: string | null;
          clinic_id: string;
          next_contact_on?: string | null;
          note?: string;
          sold_at?: string | null;
          sold_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          assigned_to?: string | null;
          clinic_id?: string;
          next_contact_on?: string | null;
          note?: string;
          sold_at?: string | null;
          sold_by?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          admin_areas: string[] | null;
          created_at: string;
          full_name: string;
          id: string;
          is_admin: boolean;
          last_login_ip: string | null;
          phone: string | null;
        };
        ComputedFields: never;
        Insert: {
          admin_areas?: string[] | null;
          created_at?: string;
          full_name?: string;
          id: string;
          is_admin?: boolean;
          last_login_ip?: string | null;
          phone?: string | null;
        };
        Update: {
          admin_areas?: string[] | null;
          created_at?: string;
          full_name?: string;
          id?: string;
          is_admin?: boolean;
          last_login_ip?: string | null;
          phone?: string | null;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          clinic_id: string;
          created_at: string;
          endpoint: string;
          id: number;
          p256dh: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          auth: string;
          clinic_id: string;
          created_at?: string;
          endpoint: string;
          id?: never;
          p256dh: string;
          user_id: string;
        };
        Update: {
          auth?: string;
          clinic_id?: string;
          created_at?: string;
          endpoint?: string;
          id?: never;
          p256dh?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      services: {
        Row: {
          required_evaluation_id: string | null;
          clinic_id: string;
          duration_minutes: number;
          id: string;
          kind: string;
          name: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          required_evaluation_id?: string | null;
          clinic_id: string;
          duration_minutes?: number;
          id?: string;
          kind?: string;
          name: string;
          sort_order?: number;
        };
        Update: {
          required_evaluation_id?: string | null;
          clinic_id?: string;
          duration_minutes?: number;
          id?: string;
          kind?: string;
          name?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "services_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      subscriptions: {
        Row: {
          clinic_id: string;
          created_at: string;
          current_period_end: string | null;
          discount_percent: number | null;
          discount_months: number | null;
          discount_started_at: string | null;
          discount_coupon_id: string | null;
          discount_id: string | null;
          current_period_start: string | null;
          grant_note: string | null;
          granted_by: string | null;
          grace_until: string | null;
          id: string;
          is_grant: boolean;
          messages_used_this_period: number;
          mp_preapproval_id: string | null;
          plan_id: number;
          next_plan_id: number | null;
          replaced_by: string | null;
          quota_alert_sent_at: string | null;
          quota_warning_sent_at: string | null;
          status: Database["public"]["Enums"]["subscription_status"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          clinic_id: string;
          created_at?: string;
          current_period_end?: string | null;
          discount_percent?: number | null;
          discount_months?: number | null;
          discount_started_at?: string | null;
          discount_coupon_id?: string | null;
          discount_id?: string | null;
          current_period_start?: string | null;
          grant_note?: string | null;
          granted_by?: string | null;
          grace_until?: string | null;
          id?: string;
          is_grant?: boolean;
          messages_used_this_period?: number;
          mp_preapproval_id?: string | null;
          plan_id: number;
          next_plan_id?: number | null;
          replaced_by?: string | null;
          quota_alert_sent_at?: string | null;
          quota_warning_sent_at?: string | null;
          status?: Database["public"]["Enums"]["subscription_status"];
          updated_at?: string;
        };
        Update: {
          clinic_id?: string;
          created_at?: string;
          current_period_end?: string | null;
          discount_percent?: number | null;
          discount_months?: number | null;
          discount_started_at?: string | null;
          discount_coupon_id?: string | null;
          discount_id?: string | null;
          current_period_start?: string | null;
          grant_note?: string | null;
          granted_by?: string | null;
          grace_until?: string | null;
          id?: string;
          is_grant?: boolean;
          messages_used_this_period?: number;
          mp_preapproval_id?: string | null;
          plan_id?: number;
          next_plan_id?: number | null;
          replaced_by?: string | null;
          quota_alert_sent_at?: string | null;
          quota_warning_sent_at?: string | null;
          status?: Database["public"]["Enums"]["subscription_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subscriptions_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_granted_by_fkey";
            columns: ["granted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "subscriptions_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
        ];
      };
      system_alert_log: {
        Row: {
          clinic_id: string | null;
          created_at: string;
          detail: string;
          emailed: boolean;
          id: number;
          kind: string;
          scope: string;
        };
        ComputedFields: never;
        Insert: {
          clinic_id?: string | null;
          created_at?: string;
          detail: string;
          emailed?: boolean;
          id?: never;
          kind: string;
          scope?: string;
        };
        Update: {
          clinic_id?: string | null;
          created_at?: string;
          detail?: string;
          emailed?: boolean;
          id?: never;
          kind?: string;
          scope?: string;
        };
        Relationships: [
          {
            foreignKeyName: "system_alert_log_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      test_usage: {
        Row: {
          clinic_id: string;
          messages: number;
          month: string;
        };
        Insert: {
          clinic_id: string;
          messages?: number;
          month: string;
        };
        Update: {
          clinic_id?: string;
          messages?: number;
          month?: string;
        };
        Relationships: [
          {
            foreignKeyName: "test_usage_clinic_id_fkey";
            columns: ["clinic_id"];
            isOneToOne: false;
            referencedRelation: "clinics";
            referencedColumns: ["id"];
          },
        ];
      };
      system_alerts: {
        Row: {
          key: string;
          last_sent_at: string;
          suppressed: number;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          last_sent_at?: string;
          suppressed?: number;
        };
        Update: {
          key?: string;
          last_sent_at?: string;
          suppressed?: number;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      add_history_progress: {
        Args: { p_clinic_id: string; p_messages: number; p_progress: number };
        Returns: undefined;
      };
      admin_my_areas: { Args: Record<PropertyKey, never>; Returns: string[] };
      admin_team: {
        Args: Record<PropertyKey, never>;
        Returns: {
          admin_areas: string[] | null;
          email: string;
          full_name: string;
          invited_pending: boolean;
          is_owner: boolean;
          last_sign_in_at: string | null;
          user_id: string;
        }[];
      };
      admin_team_remove: { Args: { p_user_id: string }; Returns: undefined };
      admin_team_set: {
        Args: { p_areas: string[]; p_email: string };
        Returns: string | null;
      };
      admin_alert_emails: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      admin_can: { Args: { p_area: string }; Returns: boolean };
      admin_clinic_members: {
        Args: { p_clinic_id: string };
        Returns: {
          created_at: string;
          email: string;
          full_name: string;
          is_admin: boolean;
          last_sign_in_at: string | null;
          phone: string | null;
          role: Database["public"]["Enums"]["member_role"];
          user_id: string;
        }[];
      };
      admin_clinics: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_at: string;
          current_period_end: string | null;
          grace_until: string | null;
          id: string;
          is_active: boolean;
          is_grant: boolean | null;
          last_message_at: string | null;
          members: number;
          message_quota: number | null;
          messages_used: number | null;
          name: string;
          owner_email: string | null;
          owner_name: string | null;
          owner_phone: string | null;
          plan_name: string | null;
          subscription_status:
            Database["public"]["Enums"]["subscription_status"] | null;
          whatsapp_display_phone: string | null;
          whatsapp_phone_number_id: string | null;
          is_internal: boolean;
          last_panel_access: string | null;
        }[];
      };
      admin_sales: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          name: string;
          created_at: string;
          owner_name: string | null;
          owner_email: string | null;
          owner_phone: string | null;
          plan_name: string | null;
          plan_price_cents: number | null;
          subscription_status:
            Database["public"]["Enums"]["subscription_status"] | null;
          current_period_end: string | null;
          grace_until: string | null;
          is_grant: boolean | null;
          whatsapp_connected: boolean;
          instagram_connected: boolean;
          assistant_on: boolean;
          messages_used: number | null;
          message_quota: number | null;
          assigned_to: string | null;
          next_contact_on: string | null;
          note: string;
          sold_by: string | null;
          sold_at: string | null;
          agenda_connected: boolean;
          agenda_in_use: boolean;
          last_message_at: string | null;
          last_panel_access: string | null;
        }[];
      };
      admin_sales_save: {
        Args: {
          p_clinic_id: string;
          p_assigned_to: string | null;
          p_next_contact_on: string | null;
          p_note: string;
          p_sold_by: string | null;
        };
        Returns: undefined;
      };
      admin_seller_limits_get: {
        Args: Record<PropertyKey, never>;
        Returns: {
          unlimited: boolean;
          max_percent: number;
          max_months: number;
          max_grant_days: number;
          max_active_coupons: number;
        }[];
      };
      admin_seller_limits_all: {
        Args: Record<PropertyKey, never>;
        Returns: {
          user_id: string;
          max_percent: number;
          max_months: number;
          max_grant_days: number;
          max_active_coupons: number;
        }[];
      };
      admin_seller_limits_set: {
        Args: {
          p_user_id: string;
          p_max_percent: number;
          p_max_months: number;
          p_max_grant_days: number;
          p_max_active_coupons: number;
        };
        Returns: undefined;
      };
      admin_coupon_create: {
        Args: {
          p_code: string;
          p_kind: string;
          p_percent: number | null;
          p_months: number | null;
          p_grant_days: number | null;
          p_grant_plan_code: string | null;
          p_plan_codes: string[] | null;
          p_expires_at: string | null;
          p_max_uses: number | null;
          p_note: string;
        };
        Returns: string;
      };
      admin_coupon_set_status: {
        Args: { p_id: string; p_status: string };
        Returns: undefined;
      };
      admin_coupons: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          code: string;
          kind: string;
          grant_days: number | null;
          grant_plan_name: string | null;
          percent_off: number | null;
          months: number | null;
          plan_codes: string[] | null;
          expires_at: string | null;
          max_uses: number | null;
          uses: number;
          status: string;
          note: string;
          created_by: string | null;
          created_by_name: string | null;
          created_at: string;
          paying: number;
        }[];
      };
      redeem_coupon: { Args: { p_code: string }; Returns: string };
      confirm_coupon_use: {
        Args: { p_clinic_id: string; p_coupon_id: string };
        Returns: boolean;
      };
      admin_discount_request: {
        Args: {
          p_clinic_id: string;
          p_kind: string;
          p_percent: number | null;
          p_months: number | null;
          p_days: number | null;
          p_note: string;
        };
        Returns: { id: string; status: string }[];
      };
      admin_discount_decide: {
        Args: { p_id: string; p_approve: boolean };
        Returns: undefined;
      };
      admin_discounts: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          clinic_id: string;
          clinic_name: string;
          kind: string;
          percent: number | null;
          months: number | null;
          days: number | null;
          note: string;
          status: string;
          error: string | null;
          requested_by: string | null;
          requested_by_name: string | null;
          created_at: string;
        }[];
      };
      panel_seen: { Args: Record<PropertyKey, never>; Returns: undefined };
      admin_set_internal: {
        Args: { p_clinic_id: string; p_internal: boolean };
        Returns: undefined;
      };
      apply_stage_rule: {
        Args: { p_contact_id: string; p_rule: string };
        Returns: undefined;
      };
      apply_subscription_payment: {
        Args: {
          p_amount_cents: number;
          p_approved: boolean;
          p_provider_payment_id: string;
          p_subscription_id: string;
        };
        Returns: boolean;
      };
      auth_email_registered: {
        Args: { p_email: string };
        Returns: boolean;
      };
      attendance_inbox: {
        Args: { p_clinic_id: string };
        Returns: {
          attendance_state: Database["public"]["Enums"]["attendance_state"];
          channel: string;
          contact_id: string | null;
          contact_name: string | null;
          contact_phone: string;
          id: number;
          instagram_username: string | null;
          last_message: string | null;
          last_message_at: string;
          last_patient_message_at: string | null;
          last_role: Database["public"]["Enums"]["message_role"] | null;
          message_count: number;
          needs_human_at: string | null;
          started_at: string;
        }[];
      };
      clinic_secret_status: { Args: { p_clinic_id: string }; Returns: Json };
      consume_test_message: {
        Args: { p_clinic_id: string; p_limit: number };
        Returns: number | null;
      };
      claim_system_alert: {
        Args: { p_key: string; p_window_minutes: number };
        Returns: {
          repeats: number;
          should_send: boolean;
        }[];
      };
      conversation_stats: {
        Args: { p_clinic_id: string; p_from: string; p_to: string };
        Returns: Json;
      };
      clinic_member_emails: {
        Args: { p_clinic_id: string };
        Returns: {
          created_at: string;
          email: string;
          full_name: string;
          last_sign_in_at: string | null;
          permissions: string[] | null;
          role: Database["public"]["Enums"]["member_role"];
          user_id: string;
        }[];
      };
      count_ai_message: {
        Args: { p_subscription_id: string };
        Returns: undefined;
      };
      dearmor: { Args: { "": string }; Returns: string };
      delete_patient_data: {
        Args: { p_clinic_id: string; p_contact_id: string };
        Returns: Json;
      };
      due_follow_ups: {
        Args: { p_limit: number };
        Returns: {
          attempt: number;
          clinic_id: string;
          contact_id: string;
          contact_name: string | null;
          conversation_id: number | null;
          failures: number;
          id: number;
          opted_out_at: string | null;
          phone: string | null;
          reason: string;
          source: string;
        }[];
      };
      due_reminders: {
        Args: Record<PropertyKey, never>;
        Returns: {
          clinic_id: string;
          contact_phone: string;
          external_ref: string | null;
          id: number;
          patient_email: string | null;
          patient_name: string;
          procedure_name: string;
          starts_at: string;
        }[];
      };
      ensure_contact: {
        Args: { p_clinic_id: string; p_name?: string; p_phone: string };
        Returns: string;
      };
      ensure_instagram_contact: {
        Args: {
          p_clinic_id: string;
          p_instagram_id: string;
          p_username?: string;
        };
        Returns: string;
      };
      funnel_stats: {
        Args: { p_clinic_id: string; p_from: string; p_to: string };
        Returns: Json;
      };
      gen_random_uuid: { Args: Record<PropertyKey, never>; Returns: string };
      gen_salt: { Args: { "": string }; Returns: string };
      get_clinic_secret: {
        Args: { p_clinic_id: string; p_kind: string };
        Returns: string;
      };
      get_clinica_experts_key: {
        Args: { p_clinic_id: string };
        Returns: string;
      };
      get_google_refresh_token: {
        Args: { p_account_id: string };
        Returns: string;
      };
      get_instagram_token: { Args: { p_clinic_id: string }; Returns: string };
      idle_conversations: {
        Args: { p_default_hours: number; p_limit: number };
        Returns: { clinic_id: string; id: number; last_message_at: string }[];
      };
      insights_dataset: {
        Args: { p_clinic_id: string; p_from: string; p_to: string };
        Returns: Json;
      };
      invoke_cron_route: { Args: { p_path: string }; Returns: number };
      is_clinic_owner: { Args: { p_clinic_id: string }; Returns: boolean };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_admin_owner: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_lumenzia_team: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_clinic_member: { Args: { p_clinic_id: string }; Returns: boolean };
      launch_status: { Args: { p_cron_secret: string }; Returns: Json };
      member_can: {
        Args: { p_area: string; p_clinic_id: string };
        Returns: boolean;
      };
      link_instagram_phone: {
        Args: { p_contact_id: string; p_phone: string };
        Returns: boolean;
      };
      pgp_armor_headers: {
        Args: { "": string };
        Returns: Record<string, unknown>[];
      };
      potential_contacts: {
        Args: { p_clinic_id: string; p_limit: number };
        Returns: {
          contact_id: string;
          conversation_id: number;
          conversations: number;
          last_contact_at: string;
          last_reason: string | null;
          last_status: string;
          last_summary: string | null;
          name: string | null;
          phone: string;
          score: number;
          stage_name: string | null;
        }[];
      };
      run_daily_cleanup: { Args: Record<PropertyKey, never>; Returns: Json };
      seed_pipeline: { Args: { p_clinic_id: string }; Returns: undefined };
      set_clinic_secret: {
        Args: { p_clinic_id: string; p_kind: string; p_value: string };
        Returns: undefined;
      };
      set_cron_app_url: { Args: { p_url: string }; Returns: undefined };
      set_clinica_experts_key: {
        Args: { p_clinic_id: string; p_key: string };
        Returns: undefined;
      };
      set_google_refresh_token: {
        Args: { p_account_id: string; p_token: string };
        Returns: undefined;
      };
      set_instagram_token: {
        Args: { p_clinic_id: string; p_token: string };
        Returns: undefined;
      };
      shares_clinic_with: { Args: { p_user_id: string }; Returns: boolean };
      storage_clinic_id: { Args: { p_name: string }; Returns: string };
      unclassified_conversations: {
        Args: { p_limit: number };
        Returns: { clinic_id: string; id: number }[];
      };
    };
    Enums: {
      appointment_status: "agendado" | "concluido" | "cancelado";
      attendance_state: "ia" | "pendente" | "equipe";
      conversation_status: "aberta" | "concluida" | "abandonada";
      integration_mode: "webhook" | "custom" | "google" | "clinica_experts";
      member_role: "owner" | "staff";
      message_role: "user" | "model" | "staff";
      payment_status: "approved" | "rejected" | "refunded";
      subscription_status: "pending" | "authorized" | "paused" | "cancelled";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      appointment_status: ["agendado", "concluido", "cancelado"],
      attendance_state: ["ia", "pendente", "equipe"],
      conversation_status: ["aberta", "concluida", "abandonada"],
      integration_mode: ["webhook", "custom", "google", "clinica_experts"],
      member_role: ["owner", "staff"],
      message_role: ["user", "model", "staff"],
      payment_status: ["approved", "rejected", "refunded"],
      subscription_status: ["pending", "authorized", "paused", "cancelled"],
    },
  },
} as const;
