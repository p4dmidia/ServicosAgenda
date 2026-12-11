export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      super_admins: {
        Row: {
          user_id: string;
          notes: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          notes?: string | null;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          notes?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      tenants: {
        Row: {
          id: string;
          name: string;
          slug: string;
          segment: string;
          status: string;
          plan: string;
          monthly_fee: number;
          owner_name: string | null;
          owner_email: string | null;
          owner_phone: string | null;
          address: string | null;
          logo_url: string | null;
          webhook_token: string | null;
          settings: Json;
          subscription_status: string | null;
          trial_ends_at: string | null;
          current_plan: string | null;
          subscription_expires_at: string | null;
          max_professionals: number | null;
          max_appointments_month: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          segment?: string;
          status?: string;
          plan?: string;
          monthly_fee?: number;
          owner_name?: string | null;
          owner_email?: string | null;
          owner_phone?: string | null;
          address?: string | null;
          logo_url?: string | null;
          webhook_token?: string | null;
          settings?: Json;
          subscription_status?: string | null;
          trial_ends_at?: string | null;
          current_plan?: string | null;
          subscription_expires_at?: string | null;
          max_professionals?: number | null;
          max_appointments_month?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          segment?: string;
          status?: string;
          plan?: string;
          monthly_fee?: number;
          owner_name?: string | null;
          owner_email?: string | null;
          owner_phone?: string | null;
          address?: string | null;
          logo_url?: string | null;
          webhook_token?: string | null;
          settings?: Json;
          subscription_status?: string | null;
          trial_ends_at?: string | null;
          current_plan?: string | null;
          subscription_expires_at?: string | null;
          max_professionals?: number | null;
          max_appointments_month?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          phone: string | null;
          avatar_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          phone?: string | null;
          avatar_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string | null;
          phone?: string | null;
          avatar_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      tenant_members: {
        Row: {
          id: string;
          tenant_id: string;
          user_id: string;
          role: string;
          permissions: Json;
          professional_id: string | null;
          is_active: boolean;
          display_name: string | null;
          email: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          user_id: string;
          role?: string;
          permissions?: Json;
          professional_id?: string | null;
          is_active?: boolean;
          display_name?: string | null;
          email?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          user_id?: string;
          role?: string;
          permissions?: Json;
          professional_id?: string | null;
          is_active?: boolean;
          display_name?: string | null;
          email?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_members_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          }
        ];
      };
      services: {
        Row: {
          id: string;
          tenant_id: string;
          name: string;
          category: string;
          duration_minutes: number;
          price: number;
          description: string | null;
          pricing_mode: string | null;
          consultation_modalities: string[] | null;
          consultation_fee: number | null;
          online_meeting_url: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          name: string;
          category?: string;
          duration_minutes?: number;
          price?: number;
          description?: string | null;
          pricing_mode?: string | null;
          consultation_modalities?: string[] | null;
          consultation_fee?: number | null;
          online_meeting_url?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          name?: string;
          category?: string;
          duration_minutes?: number;
          price?: number;
          description?: string | null;
          pricing_mode?: string | null;
          consultation_modalities?: string[] | null;
          consultation_fee?: number | null;
          online_meeting_url?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "services_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          }
        ];
      };
      professionals: {
        Row: {
          id: string;
          tenant_id: string;
          user_id: string | null;
          name: string;
          role: string | null;
          phone: string | null;
          email: string | null;
          registration_number: string | null;
          specialties: string[] | null;
          address: string | null;
          instagram: string | null;
          bio: string | null;
          color_class: string;
          photo_url: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          user_id?: string | null;
          name: string;
          role?: string | null;
          phone?: string | null;
          email?: string | null;
          registration_number?: string | null;
          specialties?: string[] | null;
          address?: string | null;
          instagram?: string | null;
          bio?: string | null;
          color_class?: string;
          photo_url?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          user_id?: string | null;
          name?: string;
          role?: string | null;
          phone?: string | null;
          email?: string | null;
          registration_number?: string | null;
          specialties?: string[] | null;
          address?: string | null;
          instagram?: string | null;
          bio?: string | null;
          color_class?: string;
          photo_url?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "professionals_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          }
        ];
      };
      clients: {
        Row: {
          id: string;
          tenant_id: string;
          user_id: string | null;
          name: string;
          phone: string;
          email: string | null;
          photo_url: string | null;
          notes: string | null;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          user_id?: string | null;
          name: string;
          phone: string;
          email?: string | null;
          photo_url?: string | null;
          notes?: string | null;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          user_id?: string | null;
          name?: string;
          phone?: string;
          email?: string | null;
          photo_url?: string | null;
          notes?: string | null;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clients_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          }
        ];
      };
      appointments: {
        Row: {
          id: string;
          tenant_id: string;
          client_id: string | null;
          service_id: string | null;
          professional_id: string | null;
          client_name: string;
          client_phone: string;
          service_name: string;
          professional_name: string;
          scheduled_at: string;
          duration_minutes: number;
          status: string;
          price: number;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          client_id?: string | null;
          service_id?: string | null;
          professional_id?: string | null;
          client_name: string;
          client_phone: string;
          service_name: string;
          professional_name: string;
          scheduled_at: string;
          duration_minutes?: number;
          status?: string;
          price?: number;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          client_id?: string | null;
          service_id?: string | null;
          professional_id?: string | null;
          client_name?: string;
          client_phone?: string;
          service_name?: string;
          professional_name?: string;
          scheduled_at?: string;
          duration_minutes?: number;
          status?: string;
          price?: number;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appointments_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          }
        ];
      };
      financial_transactions: {
        Row: {
          id: string;
          tenant_id: string;
          appointment_id: string | null;
          description: string;
          amount: number;
          type: string;
          category: string;
          payment_method: string | null;
          status: string;
          due_date: string;
          paid_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          appointment_id?: string | null;
          description: string;
          amount: number;
          type: string;
          category: string;
          payment_method?: string | null;
          status?: string;
          due_date?: string;
          paid_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          appointment_id?: string | null;
          description?: string;
          amount?: number;
          type?: string;
          category?: string;
          payment_method?: string | null;
          status?: string;
          due_date?: string;
          paid_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      stock_products: {
        Row: {
          id: string;
          tenant_id: string;
          sku: string | null;
          name: string;
          category: string;
          cost_price: number;
          sale_price: number;
          stock_quantity: number;
          min_stock_alert: number;
          unit: string;
          supplier: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          sku?: string | null;
          name: string;
          category: string;
          cost_price?: number;
          sale_price?: number;
          stock_quantity?: number;
          min_stock_alert?: number;
          unit?: string;
          supplier?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          sku?: string | null;
          name?: string;
          category?: string;
          cost_price?: number;
          sale_price?: number;
          stock_quantity?: number;
          min_stock_alert?: number;
          unit?: string;
          supplier?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      stock_movements: {
        Row: {
          id: string;
          tenant_id: string;
          product_id: string;
          type: string;
          quantity: number;
          unit_cost: number | null;
          reason: string | null;
          operator_name: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          product_id: string;
          type: string;
          quantity: number;
          unit_cost?: number | null;
          reason?: string | null;
          operator_name?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          product_id?: string;
          type?: string;
          quantity?: number;
          unit_cost?: number | null;
          reason?: string | null;
          operator_name?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      subscription_plans: {
        Row: {
          id: string;
          tenant_id: string;
          name: string;
          category: string;
          price: number;
          interval: string;
          description: string | null;
          included_services: Json;
          max_sessions_per_month: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          name: string;
          category: string;
          price: number;
          interval?: string;
          description?: string | null;
          included_services?: Json;
          max_sessions_per_month?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          name?: string;
          category?: string;
          price?: number;
          interval?: string;
          description?: string | null;
          included_services?: Json;
          max_sessions_per_month?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      client_subscriptions: {
        Row: {
          id: string;
          tenant_id: string;
          client_id: string;
          plan_id: string;
          status: string;
          payment_method: string | null;
          start_date: string;
          next_billing_date: string;
          sessions_used: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          client_id: string;
          plan_id: string;
          status?: string;
          payment_method?: string | null;
          start_date?: string;
          next_billing_date: string;
          sessions_used?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          client_id?: string;
          plan_id?: string;
          status?: string;
          payment_method?: string | null;
          start_date?: string;
          next_billing_date?: string;
          sessions_used?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      loyalty_accounts: {
        Row: {
          id: string;
          tenant_id: string;
          client_id: string;
          points_balance: number;
          cashback_balance: number;
          total_earned_cashback: number;
          total_redeemed_cashback: number;
          last_movement_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          client_id: string;
          points_balance?: number;
          cashback_balance?: number;
          total_earned_cashback?: number;
          total_redeemed_cashback?: number;
          last_movement_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          client_id?: string;
          points_balance?: number;
          cashback_balance?: number;
          total_earned_cashback?: number;
          total_redeemed_cashback?: number;
          last_movement_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      loyalty_transactions: {
        Row: {
          id: string;
          tenant_id: string;
          account_id: string;
          type: string;
          points: number;
          cashback_amount: number;
          description: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          account_id: string;
          type: string;
          points?: number;
          cashback_amount?: number;
          description?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          account_id?: string;
          type?: string;
          points?: number;
          cashback_amount?: number;
          description?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          tenant_id: string | null;
          user_id: string | null;
          action: string;
          resource: string;
          resource_id: string | null;
          details: Json;
          ip_address: string | null;
          user_agent: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          tenant_id?: string | null;
          user_id?: string | null;
          action: string;
          resource: string;
          resource_id?: string | null;
          details?: Json;
          ip_address?: string | null;
          user_agent?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string | null;
          user_id?: string | null;
          action?: string;
          resource?: string;
          resource_id?: string | null;
          details?: Json;
          ip_address?: string | null;
          user_agent?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      schedule_blocks: {
        Row: {
          id: string;
          tenant_id: string;
          professional_id: string | null;
          professional_name: string;
          block_date: string;
          start_time: string;
          duration_minutes: number;
          reason: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          professional_id?: string | null;
          professional_name: string;
          block_date: string;
          start_time: string;
          duration_minutes?: number;
          reason?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          professional_id?: string | null;
          professional_name?: string;
          block_date?: string;
          start_time?: string;
          duration_minutes?: number;
          reason?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      booking_payments: {
        Row: {
          id: string;
          tenant_id: string;
          appointment_id: string | null;
          client_name: string;
          client_phone: string | null;
          service_name: string;
          total_service_price: number;
          deposit_amount: number;
          deposit_percentage: number | null;
          remaining_amount: number;
          payment_status: string;
          payment_gateway: string | null;
          charge_type: string | null;
          pix_qr_code: string | null;
          pix_copy_paste: string | null;
          paid_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          appointment_id?: string | null;
          client_name: string;
          client_phone?: string | null;
          service_name: string;
          total_service_price: number;
          deposit_amount: number;
          deposit_percentage?: number | null;
          remaining_amount: number;
          payment_status?: string;
          payment_gateway?: string | null;
          charge_type?: string | null;
          pix_qr_code?: string | null;
          pix_copy_paste?: string | null;
          paid_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          appointment_id?: string | null;
          client_name?: string;
          client_phone?: string | null;
          service_name?: string;
          total_service_price?: number;
          deposit_amount?: number;
          deposit_percentage?: number | null;
          remaining_amount?: number;
          payment_status?: string;
          payment_gateway?: string | null;
          charge_type?: string | null;
          pix_qr_code?: string | null;
          pix_copy_paste?: string | null;
          paid_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      saas_invoices: {
        Row: {
          id: string;
          tenant_id: string;
          plan_id: string;
          plan_name: string;
          amount: number;
          billing_cycle: string;
          status: string;
          gateway: string | null;
          payment_method: string | null;
          external_reference: string | null;
          pix_qr_code: string | null;
          pix_copy_paste: string | null;
          paid_at: string | null;
          expires_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          plan_id: string;
          plan_name: string;
          amount: number;
          billing_cycle?: string;
          status?: string;
          gateway?: string | null;
          payment_method?: string | null;
          external_reference?: string | null;
          pix_qr_code?: string | null;
          pix_copy_paste?: string | null;
          paid_at?: string | null;
          expires_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          plan_id?: string;
          plan_name?: string;
          amount?: number;
          billing_cycle?: string;
          status?: string;
          gateway?: string | null;
          payment_method?: string | null;
          external_reference?: string | null;
          pix_qr_code?: string | null;
          pix_copy_paste?: string | null;
          paid_at?: string | null;
          expires_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      custom_forms: {
        Row: {
          id: string;
          tenant_id: string;
          title: string;
          description: string | null;
          category: string;
          linked_service_ids: Json;
          is_required: boolean;
          has_product_data_section: boolean;
          active: boolean;
          sections: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          title: string;
          description?: string | null;
          category?: string;
          linked_service_ids?: Json;
          is_required?: boolean;
          has_product_data_section?: boolean;
          active?: boolean;
          sections?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          title?: string;
          description?: string | null;
          category?: string;
          linked_service_ids?: Json;
          is_required?: boolean;
          has_product_data_section?: boolean;
          active?: boolean;
          sections?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      form_submissions: {
        Row: {
          id: string;
          tenant_id: string;
          form_id: string | null;
          form_title: string;
          client_id: string | null;
          client_name: string;
          client_phone: string | null;
          client_email: string | null;
          service_id: string | null;
          service_name: string | null;
          professional_name: string | null;
          appointment_id: string | null;
          answers: Json;
          product_data: Json | null;
          signature_accepted: boolean;
          status: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          form_id?: string | null;
          form_title: string;
          client_id?: string | null;
          client_name: string;
          client_phone?: string | null;
          client_email?: string | null;
          service_id?: string | null;
          service_name?: string | null;
          professional_name?: string | null;
          appointment_id?: string | null;
          answers?: Json;
          product_data?: Json | null;
          signature_accepted?: boolean;
          status?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          form_id?: string | null;
          form_title?: string;
          client_id?: string | null;
          client_name?: string;
          client_phone?: string | null;
          client_email?: string | null;
          service_id?: string | null;
          service_name?: string | null;
          professional_name?: string | null;
          appointment_id?: string | null;
          answers?: Json;
          product_data?: Json | null;
          signature_accepted?: boolean;
          status?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      marketing_campaigns: {
        Row: {
          id: string;
          tenant_id: string;
          name: string;
          target_segment: string;
          target_count: number;
          channel: string;
          status: string;
          messages_sent: number;
          conversions: number;
          revenue_generated: number;
          template_message: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          name: string;
          target_segment: string;
          target_count?: number;
          channel?: string;
          status?: string;
          messages_sent?: number;
          conversions?: number;
          revenue_generated?: number;
          template_message: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          name?: string;
          target_segment?: string;
          target_count?: number;
          channel?: string;
          status?: string;
          messages_sent?: number;
          conversions?: number;
          revenue_generated?: number;
          template_message?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      marketing_coupons: {
        Row: {
          id: string;
          tenant_id: string;
          code: string;
          type: string;
          value: number;
          used_count: number;
          max_uses: number;
          valid_until: string;
          status: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          code: string;
          type?: string;
          value: number;
          used_count?: number;
          max_uses?: number;
          valid_until?: string;
          status?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          code?: string;
          type?: string;
          value?: number;
          used_count?: number;
          max_uses?: number;
          valid_until?: string;
          status?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      affiliates: {
        Row: {
          id: string;
          tenant_id: string;
          name: string;
          email: string;
          phone: string | null;
          referral_code: string;
          referral_link: string;
          commission_percent: number;
          total_leads: number;
          total_conversions: number;
          total_commission_earned: number;
          total_commission_paid: number;
          pending_balance: number;
          status: string;
          pix_key: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          name: string;
          email: string;
          phone?: string | null;
          referral_code: string;
          referral_link: string;
          commission_percent?: number;
          total_leads?: number;
          total_conversions?: number;
          total_commission_earned?: number;
          total_commission_paid?: number;
          pending_balance?: number;
          status?: string;
          pix_key?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          name?: string;
          email?: string;
          phone?: string | null;
          referral_code?: string;
          referral_link?: string;
          commission_percent?: number;
          total_leads?: number;
          total_conversions?: number;
          total_commission_earned?: number;
          total_commission_paid?: number;
          pending_balance?: number;
          status?: string;
          pix_key?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      affiliate_leads: {
        Row: {
          id: string;
          tenant_id: string;
          affiliate_id: string | null;
          affiliate_name: string;
          clinic_name: string;
          owner_name: string;
          plan_name: string;
          monthly_value: number;
          commission_value: number;
          status: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          affiliate_id?: string | null;
          affiliate_name: string;
          clinic_name: string;
          owner_name: string;
          plan_name: string;
          monthly_value?: number;
          commission_value?: number;
          status?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          affiliate_id?: string | null;
          affiliate_name?: string;
          clinic_name?: string;
          owner_name?: string;
          plan_name?: string;
          monthly_value?: number;
          commission_value?: number;
          status?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      support_tickets: {
        Row: {
          id: string;
          tenant_id: string;
          user_id: string | null;
          subject: string;
          description: string | null;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          user_id?: string | null;
          subject: string;
          description?: string | null;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          user_id?: string | null;
          subject?: string;
          description?: string | null;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      chatbot_flows: {
        Row: {
          id: string;
          tenant_id: string;
          enabled: boolean;
          bot_name: string;
          fallback_message: string | null;
          human_handoff_phone: string | null;
          nodes: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          enabled?: boolean;
          bot_name?: string;
          fallback_message?: string | null;
          human_handoff_phone?: string | null;
          nodes?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          enabled?: boolean;
          bot_name?: string;
          fallback_message?: string | null;
          human_handoff_phone?: string | null;
          nodes?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      whatsapp_triggers: {
        Row: {
          id: string;
          tenant_id: string;
          trigger_key: string;
          title: string;
          category: string;
          timing: string;
          description: string | null;
          enabled: boolean;
          template: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          trigger_key: string;
          title: string;
          category: string;
          timing: string;
          description?: string | null;
          enabled?: boolean;
          template: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          trigger_key?: string;
          title?: string;
          category?: string;
          timing?: string;
          description?: string | null;
          enabled?: boolean;
          template?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      whatsapp_logs: {
        Row: {
          id: string;
          tenant_id: string;
          client_name: string;
          client_phone: string;
          trigger_title: string;
          message_preview: string | null;
          status: string;
          provider_message_id: string | null;
          error_message: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          client_name: string;
          client_phone: string;
          trigger_title: string;
          message_preview?: string | null;
          status?: string;
          provider_message_id?: string | null;
          error_message?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          client_name?: string;
          client_phone?: string;
          trigger_title?: string;
          message_preview?: string | null;
          status?: string;
          provider_message_id?: string | null;
          error_message?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      user_onboarding_progress: {
        Row: {
          id: string;
          tenant_id: string;
          user_id: string;
          status: string;
          current_step_id: string | null;
          completed_step_ids: Json;
          started_at: string | null;
          completed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          tenant_id: string;
          user_id: string;
          status?: string;
          current_step_id?: string | null;
          completed_step_ids?: Json;
          started_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          tenant_id?: string;
          user_id?: string;
          status?: string;
          current_step_id?: string | null;
          completed_step_ids?: Json;
          started_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      public_tenant_info: {
        Row: {
          id: string;
          name: string;
          slug: string;
          segment: string;
          logo_url: string | null;
          settings: Json;
        };
        Insert: {
          id?: string;
          name?: string;
          slug?: string;
          segment?: string;
          logo_url?: string | null;
          settings?: Json;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          segment?: string;
          logo_url?: string | null;
          settings?: Json;
        };
        Relationships: [];
      };
    };
    Functions: {
      get_available_slots: {
        Args: {
          p_tenant_id: string;
          p_professional_id: string | null;
          p_date: string;
        };
        Returns: {
          scheduled_at: string;
          duration_minutes: number;
        }[];
      };
      is_super_admin: {
        Args: {
          check_user_id?: string;
        };
        Returns: boolean;
      };
      is_tenant_member: {
        Args: {
          target_tenant_id: string;
          check_user_id?: string;
        };
        Returns: boolean;
      };
      get_user_role_in_tenant: {
        Args: {
          target_tenant_id: string;
          check_user_id?: string;
        };
        Returns: string;
      };
      register_new_company: {
        Args: {
          p_business_name: string;
          p_segment: string;
          p_owner_name: string;
          p_owner_phone?: string | null;
        };
        Returns: Database['public']['Tables']['tenants']['Row'];
      };
      get_busy_slots: {
        Args: {
          p_tenant_id: string;
          p_date_start: string;
          p_date_end: string;
        };
        Returns: {
          scheduled_at: string;
          duration_minutes: number;
          professional_id: string | null;
          professional_name: string | null;
        }[];
      };
      create_public_booking: {
        Args: {
          p_tenant_id: string;
          p_client_name: string;
          p_client_phone: string;
          p_client_email?: string | null;
          p_service_id?: string | null;
          p_service_name?: string;
          p_professional_id?: string | null;
          p_professional_name?: string;
          p_scheduled_at?: string;
          p_duration_minutes?: number;
          p_price?: number;
          p_status?: string;
          p_notes?: string | null;
        };
        Returns: Json;
      };
    };
  };
}
