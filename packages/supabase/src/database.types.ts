export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      account_custom_roles: {
        Row: {
          account_id: string
          created_at: string | null
          created_by: string | null
          description: string | null
          display_name: string
          hierarchy_level: number
          id: string
          is_active: boolean | null
          role_name: string
          updated_at: string | null
        }
        Insert: {
          account_id: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          display_name: string
          hierarchy_level?: number
          id?: string
          is_active?: boolean | null
          role_name: string
          updated_at?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          display_name?: string
          hierarchy_level?: number
          id?: string
          is_active?: boolean | null
          role_name?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "account_custom_roles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_custom_roles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "account_custom_roles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_custom_roles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      account_documents: {
        Row: {
          account_id: string | null
          created_at: string | null
          document_name: string
          document_type: string
          file_name: string
          file_size: number | null
          id: string
          lsp_application_id: string | null
          mime_type: string | null
          notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          shipper_application_id: string | null
          status: string | null
          storage_path: string
          updated_at: string | null
          uploaded_by: string | null
          verification_notes: string | null
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          account_id?: string | null
          created_at?: string | null
          document_name: string
          document_type: string
          file_name: string
          file_size?: number | null
          id?: string
          lsp_application_id?: string | null
          mime_type?: string | null
          notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          shipper_application_id?: string | null
          status?: string | null
          storage_path: string
          updated_at?: string | null
          uploaded_by?: string | null
          verification_notes?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          account_id?: string | null
          created_at?: string | null
          document_name?: string
          document_type?: string
          file_name?: string
          file_size?: number | null
          id?: string
          lsp_application_id?: string | null
          mime_type?: string | null
          notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          shipper_application_id?: string | null
          status?: string | null
          storage_path?: string
          updated_at?: string | null
          uploaded_by?: string | null
          verification_notes?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "account_documents_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_documents_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "account_documents_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_documents_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_documents_lsp_application_id_fkey"
            columns: ["lsp_application_id"]
            isOneToOne: false
            referencedRelation: "lsp_account_applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_documents_shipper_application_id_fkey"
            columns: ["shipper_application_id"]
            isOneToOne: false
            referencedRelation: "shipper_account_applications"
            referencedColumns: ["id"]
          },
        ]
      }
      account_exchange_rates: {
        Row: {
          account_id: string
          created_at: string
          created_by: string | null
          effective_from: string
          effective_to: string | null
          from_currency: string
          id: string
          is_active: boolean
          rate: number
          to_currency: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          account_id: string
          created_at?: string
          created_by?: string | null
          effective_from: string
          effective_to?: string | null
          from_currency: string
          id?: string
          is_active?: boolean
          rate: number
          to_currency: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_to?: string | null
          from_currency?: string
          id?: string
          is_active?: boolean
          rate?: number
          to_currency?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "account_exchange_rates_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_exchange_rates_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "account_exchange_rates_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_exchange_rates_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      account_role_permissions: {
        Row: {
          account_id: string
          created_at: string | null
          id: string
          permission: Database["public"]["Enums"]["app_permissions"]
          role_name: string
        }
        Insert: {
          account_id: string
          created_at?: string | null
          id?: string
          permission: Database["public"]["Enums"]["app_permissions"]
          role_name: string
        }
        Update: {
          account_id?: string
          created_at?: string | null
          id?: string
          permission?: Database["public"]["Enums"]["app_permissions"]
          role_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_role_permissions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_role_permissions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "account_role_permissions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_role_permissions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_role_permissions_account_id_role_name_fkey"
            columns: ["account_id", "role_name"]
            isOneToOne: false
            referencedRelation: "account_custom_roles"
            referencedColumns: ["account_id", "role_name"]
          },
        ]
      }
      account_subscriptions: {
        Row: {
          account_id: string
          approval_notes: string | null
          approved_at: string | null
          approved_by: string | null
          billing_cycle: string | null
          billing_email: string | null
          created_at: string | null
          current_period_end: string
          current_period_start: string
          id: string
          next_billing_date: string | null
          payment_method_id: string | null
          pricing_tier_id: string
          rejection_reason: string | null
          status: string | null
          updated_at: string | null
        }
        Insert: {
          account_id: string
          approval_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          billing_cycle?: string | null
          billing_email?: string | null
          created_at?: string | null
          current_period_end?: string
          current_period_start?: string
          id?: string
          next_billing_date?: string | null
          payment_method_id?: string | null
          pricing_tier_id: string
          rejection_reason?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          account_id?: string
          approval_notes?: string | null
          approved_at?: string | null
          approved_by?: string | null
          billing_cycle?: string | null
          billing_email?: string | null
          created_at?: string | null
          current_period_end?: string
          current_period_start?: string
          id?: string
          next_billing_date?: string | null
          payment_method_id?: string | null
          pricing_tier_id?: string
          rejection_reason?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "account_subscriptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_subscriptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "account_subscriptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_subscriptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_subscriptions_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tier_limits_view"
            referencedColumns: ["pricing_tier_id"]
          },
          {
            foreignKeyName: "account_subscriptions_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      account_tax_rates: {
        Row: {
          account_id: string
          created_at: string
          created_by: string | null
          effective_from: string | null
          effective_to: string | null
          id: string
          is_active: boolean
          rate: number
          tax_type_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          account_id: string
          created_at?: string
          created_by?: string | null
          effective_from?: string | null
          effective_to?: string | null
          id?: string
          is_active?: boolean
          rate: number
          tax_type_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string
          created_by?: string | null
          effective_from?: string | null
          effective_to?: string | null
          id?: string
          is_active?: boolean
          rate?: number
          tax_type_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "account_tax_rates_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_tax_rates_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "account_tax_rates_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_tax_rates_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_tax_rates_tax_type_id_fkey"
            columns: ["tax_type_id"]
            isOneToOne: false
            referencedRelation: "tax_types"
            referencedColumns: ["id"]
          },
        ]
      }
      accounts: {
        Row: {
          account_type: string
          base_currency: string | null
          created_at: string | null
          created_by: string | null
          email: string | null
          id: string
          is_personal_account: boolean
          name: string
          picture_url: string | null
          primary_owner_user_id: string
          public_data: Json
          settings: Json | null
          slug: string | null
          task_escalation_days: number | null
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          account_type?: string
          base_currency?: string | null
          created_at?: string | null
          created_by?: string | null
          email?: string | null
          id?: string
          is_personal_account?: boolean
          name: string
          picture_url?: string | null
          primary_owner_user_id?: string
          public_data?: Json
          settings?: Json | null
          slug?: string | null
          task_escalation_days?: number | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          account_type?: string
          base_currency?: string | null
          created_at?: string | null
          created_by?: string | null
          email?: string | null
          id?: string
          is_personal_account?: boolean
          name?: string
          picture_url?: string | null
          primary_owner_user_id?: string
          public_data?: Json
          settings?: Json | null
          slug?: string | null
          task_escalation_days?: number | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accounts_base_currency_fkey"
            columns: ["base_currency"]
            isOneToOne: false
            referencedRelation: "currencies"
            referencedColumns: ["currency_code"]
          },
          {
            foreignKeyName: "accounts_base_currency_fkey"
            columns: ["base_currency"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["currency_code"]
          },
        ]
      }
      accounts_memberships: {
        Row: {
          account_id: string
          account_role: string
          created_at: string
          created_by: string | null
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          account_id: string
          account_role: string
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          account_id?: string
          account_role?: string
          created_at?: string
          created_by?: string | null
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounts_memberships_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_memberships_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "accounts_memberships_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_memberships_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounts_memberships_account_role_fkey"
            columns: ["account_role"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["name"]
          },
        ]
      }
      activities: {
        Row: {
          account_id: string
          activity_name: string
          category: string | null
          charge_code_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          last_modified: string
          rate: number | null
          sub_category: string | null
          updated_by: string | null
        }
        Insert: {
          account_id: string
          activity_name: string
          category?: string | null
          charge_code_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          last_modified?: string
          rate?: number | null
          sub_category?: string | null
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          activity_name?: string
          category?: string | null
          charge_code_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          last_modified?: string
          rate?: number | null
          sub_category?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activities_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "activities_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      agreement_types: {
        Row: {
          account_id: string
          agreement_type: Database["public"]["Enums"]["agreement_type"]
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          last_modified: string
          updated_by: string | null
        }
        Insert: {
          account_id: string
          agreement_type: Database["public"]["Enums"]["agreement_type"]
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          last_modified?: string
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          agreement_type?: Database["public"]["Enums"]["agreement_type"]
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          last_modified?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agreement_types_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agreement_types_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "agreement_types_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agreement_types_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_provider_api_keys: {
        Row: {
          account_id: string
          created_at: string
          created_by: string | null
          encrypted_api_key: Json
          id: string
          is_active: boolean
          provider: Database["public"]["Enums"]["ai_provider"]
          updated_at: string
        }
        Insert: {
          account_id: string
          created_at?: string
          created_by?: string | null
          encrypted_api_key: Json
          id?: string
          is_active?: boolean
          provider: Database["public"]["Enums"]["ai_provider"]
          updated_at?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          created_by?: string | null
          encrypted_api_key?: Json
          id?: string
          is_active?: boolean
          provider?: Database["public"]["Enums"]["ai_provider"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_provider_api_keys_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_provider_api_keys_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "ai_provider_api_keys_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_provider_api_keys_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_token_usage: {
        Row: {
          account_id: string
          created_at: string
          id: string
          input_tokens: number
          invoice_id: string | null
          model_name: string
          output_tokens: number
          processing_timestamp: string
          provider: Database["public"]["Enums"]["ai_provider"]
          source: string
          status: string
          total_tokens: number
          uses_custom_api_key: boolean
        }
        Insert: {
          account_id: string
          created_at?: string
          id?: string
          input_tokens?: number
          invoice_id?: string | null
          model_name: string
          output_tokens?: number
          processing_timestamp?: string
          provider: Database["public"]["Enums"]["ai_provider"]
          source: string
          status?: string
          total_tokens?: number
          uses_custom_api_key?: boolean
        }
        Update: {
          account_id?: string
          created_at?: string
          id?: string
          input_tokens?: number
          invoice_id?: string | null
          model_name?: string
          output_tokens?: number
          processing_timestamp?: string
          provider?: Database["public"]["Enums"]["ai_provider"]
          source?: string
          status?: string
          total_tokens?: number
          uses_custom_api_key?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "ai_token_usage_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_token_usage_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "ai_token_usage_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_token_usage_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_token_usage_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_token_usage_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_token_usage_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
        ]
      }
      app_config: {
        Row: {
          created_at: string | null
          key: string
          updated_at: string | null
          value: string | null
        }
        Insert: {
          created_at?: string | null
          key: string
          updated_at?: string | null
          value?: string | null
        }
        Update: {
          created_at?: string | null
          key?: string
          updated_at?: string | null
          value?: string | null
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string | null
          created_at: string | null
          details: Json | null
          id: string
          record_id: string | null
          table_name: string | null
          user_id: string | null
        }
        Insert: {
          action?: string | null
          created_at?: string | null
          details?: Json | null
          id?: string
          record_id?: string | null
          table_name?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string | null
          created_at?: string | null
          details?: Json | null
          id?: string
          record_id?: string | null
          table_name?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      billing_customers: {
        Row: {
          account_id: string
          customer_id: string
          email: string | null
          id: number
          provider: Database["public"]["Enums"]["billing_provider"]
        }
        Insert: {
          account_id: string
          customer_id: string
          email?: string | null
          id?: number
          provider: Database["public"]["Enums"]["billing_provider"]
        }
        Update: {
          account_id?: string
          customer_id?: string
          email?: string | null
          id?: number
          provider?: Database["public"]["Enums"]["billing_provider"]
        }
        Relationships: [
          {
            foreignKeyName: "billing_customers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_customers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "billing_customers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_customers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_cycles: {
        Row: {
          account_id: string
          base_amount: number
          billing_period: string
          billing_provider:
            | Database["public"]["Enums"]["billing_provider"]
            | null
          created_at: string | null
          id: string
          invoice_id: string | null
          overage_amount: number
          period_end: string
          period_start: string
          pricing_tier_id: string | null
          pricing_tier_name: string | null
          status: string
          subscription_id: string | null
          total_amount: number
          updated_at: string | null
        }
        Insert: {
          account_id: string
          base_amount?: number
          billing_period: string
          billing_provider?:
            | Database["public"]["Enums"]["billing_provider"]
            | null
          created_at?: string | null
          id?: string
          invoice_id?: string | null
          overage_amount?: number
          period_end: string
          period_start: string
          pricing_tier_id?: string | null
          pricing_tier_name?: string | null
          status?: string
          subscription_id?: string | null
          total_amount?: number
          updated_at?: string | null
        }
        Update: {
          account_id?: string
          base_amount?: number
          billing_period?: string
          billing_provider?:
            | Database["public"]["Enums"]["billing_provider"]
            | null
          created_at?: string | null
          id?: string
          invoice_id?: string | null
          overage_amount?: number
          period_end?: string
          period_start?: string
          pricing_tier_id?: string | null
          pricing_tier_name?: string | null
          status?: string
          subscription_id?: string | null
          total_amount?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_cycles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_cycles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "billing_cycles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_cycles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_cycles_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tier_limits_view"
            referencedColumns: ["pricing_tier_id"]
          },
          {
            foreignKeyName: "billing_cycles_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_cycles_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_usage_events: {
        Row: {
          account_id: string
          created_at: string | null
          event_data: Json
          event_type: string
          id: string
          processed_at: string | null
        }
        Insert: {
          account_id: string
          created_at?: string | null
          event_data: Json
          event_type: string
          id?: string
          processed_at?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string | null
          event_data?: Json
          event_type?: string
          id?: string
          processed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_usage_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_usage_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "billing_usage_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_usage_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_members: {
        Row: {
          created_at: string | null
          created_by: string | null
          role: Database["public"]["Enums"]["blog_member_role"]
          updated_at: string | null
          updated_by: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          role?: Database["public"]["Enums"]["blog_member_role"]
          updated_at?: string | null
          updated_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          role?: Database["public"]["Enums"]["blog_member_role"]
          updated_at?: string | null
          updated_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      blog_posts: {
        Row: {
          author_id: string | null
          categories: string[]
          content: string
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string
          image_url: string | null
          language: string
          published_at: string | null
          reviewed_by: string | null
          slug: string
          status: Database["public"]["Enums"]["blog_post_status"]
          tags: string[]
          title: string
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          author_id?: string | null
          categories?: string[]
          content?: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          image_url?: string | null
          language?: string
          published_at?: string | null
          reviewed_by?: string | null
          slug: string
          status?: Database["public"]["Enums"]["blog_post_status"]
          tags?: string[]
          title: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          author_id?: string | null
          categories?: string[]
          content?: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          image_url?: string | null
          language?: string
          published_at?: string | null
          reviewed_by?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["blog_post_status"]
          tags?: string[]
          title?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      bulk_validation_batches: {
        Row: {
          account_id: string
          completed_at: string | null
          completed_count: number
          created_at: string
          created_by: string | null
          failed_count: number
          id: string
          invoice_ids: string[]
          last_processed_invoice_id: string | null
          status: string
          total_count: number
        }
        Insert: {
          account_id: string
          completed_at?: string | null
          completed_count?: number
          created_at?: string
          created_by?: string | null
          failed_count?: number
          id?: string
          invoice_ids: string[]
          last_processed_invoice_id?: string | null
          status?: string
          total_count?: number
        }
        Update: {
          account_id?: string
          completed_at?: string | null
          completed_count?: number
          created_at?: string
          created_by?: string | null
          failed_count?: number
          id?: string
          invoice_ids?: string[]
          last_processed_invoice_id?: string | null
          status?: string
          total_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "bulk_validation_batches_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bulk_validation_batches_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "bulk_validation_batches_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bulk_validation_batches_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      carrier_tariff_bands: {
        Row: {
          band_from: number
          band_to: number | null
          created_at: string
          id: string
          rate_per_unit: number
          tariff_id: string
          uom_id: string
          updated_at: string
        }
        Insert: {
          band_from: number
          band_to?: number | null
          created_at?: string
          id?: string
          rate_per_unit: number
          tariff_id: string
          uom_id: string
          updated_at?: string
        }
        Update: {
          band_from?: number
          band_to?: number | null
          created_at?: string
          id?: string
          rate_per_unit?: number
          tariff_id?: string
          uom_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "carrier_tariff_bands_tariff_id_fkey"
            columns: ["tariff_id"]
            isOneToOne: false
            referencedRelation: "carrier_tariffs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariff_bands_uom_id_fkey"
            columns: ["uom_id"]
            isOneToOne: false
            referencedRelation: "units_of_measurement"
            referencedColumns: ["id"]
          },
        ]
      }
      carrier_tariffs: {
        Row: {
          account_id: string
          carrier_id: string
          charge_code_id: string
          created_at: string
          created_by: string | null
          currency: string
          effective_from: string
          effective_to: string | null
          event_type_id: string | null
          free_days: number
          geo_scope_type: Database["public"]["Enums"]["geo_scope_type"]
          geo_scope_value: string
          id: string
          is_active: boolean
          rate_card_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          account_id: string
          carrier_id: string
          charge_code_id: string
          created_at?: string
          created_by?: string | null
          currency: string
          effective_from: string
          effective_to?: string | null
          event_type_id?: string | null
          free_days?: number
          geo_scope_type: Database["public"]["Enums"]["geo_scope_type"]
          geo_scope_value: string
          id?: string
          is_active?: boolean
          rate_card_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          carrier_id?: string
          charge_code_id?: string
          created_at?: string
          created_by?: string | null
          currency?: string
          effective_from?: string
          effective_to?: string | null
          event_type_id?: string | null
          free_days?: number
          geo_scope_type?: Database["public"]["Enums"]["geo_scope_type"]
          geo_scope_value?: string
          id?: string
          is_active?: boolean
          rate_card_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "carrier_tariffs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariffs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "carrier_tariffs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariffs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariffs_carrier_id_fkey"
            columns: ["carrier_id"]
            isOneToOne: false
            referencedRelation: "carriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariffs_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariffs_event_type_id_fkey"
            columns: ["event_type_id"]
            isOneToOne: false
            referencedRelation: "event_trigger_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariffs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "carrier_tariffs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariffs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariffs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariffs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariffs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariffs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariffs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "carrier_tariffs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carrier_tariffs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
        ]
      }
      carriers: {
        Row: {
          carrier_code: string
          carrier_name: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          last_modified: string
          merged_into_carrier_id: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          submitted_by_account_id: string | null
          updated_by: string | null
        }
        Insert: {
          carrier_code: string
          carrier_name: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          last_modified?: string
          merged_into_carrier_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_by_account_id?: string | null
          updated_by?: string | null
        }
        Update: {
          carrier_code?: string
          carrier_name?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          last_modified?: string
          merged_into_carrier_id?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_by_account_id?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "carriers_merged_into_carrier_id_fkey"
            columns: ["merged_into_carrier_id"]
            isOneToOne: false
            referencedRelation: "carriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carriers_submitted_by_account_id_fkey"
            columns: ["submitted_by_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carriers_submitted_by_account_id_fkey"
            columns: ["submitted_by_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "carriers_submitted_by_account_id_fkey"
            columns: ["submitted_by_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carriers_submitted_by_account_id_fkey"
            columns: ["submitted_by_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_codes: {
        Row: {
          applicable_modes: string[] | null
          category: string | null
          charge_code: number
          charge_display_name: string | null
          charge_name: string
          created_at: string | null
          created_by: string | null
          description: string | null
          display_order: number | null
          event_type_id: string | null
          id: string
          is_active: boolean | null
          is_standard: boolean | null
          is_tiered: boolean
          segment: string | null
          sort_order: number | null
          sub_category: string | null
          tier_uom_id: string | null
          unit_of_measurement: string | null
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          applicable_modes?: string[] | null
          category?: string | null
          charge_code: number
          charge_display_name?: string | null
          charge_name: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          display_order?: number | null
          event_type_id?: string | null
          id?: string
          is_active?: boolean | null
          is_standard?: boolean | null
          is_tiered?: boolean
          segment?: string | null
          sort_order?: number | null
          sub_category?: string | null
          tier_uom_id?: string | null
          unit_of_measurement?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          applicable_modes?: string[] | null
          category?: string | null
          charge_code?: number
          charge_display_name?: string | null
          charge_name?: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          display_order?: number | null
          event_type_id?: string | null
          id?: string
          is_active?: boolean | null
          is_standard?: boolean | null
          is_tiered?: boolean
          segment?: string | null
          sort_order?: number | null
          sub_category?: string | null
          tier_uom_id?: string | null
          unit_of_measurement?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "charge_codes_event_type_id_fkey"
            columns: ["event_type_id"]
            isOneToOne: false
            referencedRelation: "event_trigger_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_codes_tier_uom_id_fkey"
            columns: ["tier_uom_id"]
            isOneToOne: false
            referencedRelation: "units_of_measurement"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_codes_backup: {
        Row: {
          category: string | null
          charge_code: number | null
          charge_display_name: string | null
          charge_name: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string | null
          is_active: boolean | null
          segment: string | null
          sort_order: number | null
          sub_category: string | null
          unit_of_measurement: string | null
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          category?: string | null
          charge_code?: number | null
          charge_display_name?: string | null
          charge_name?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string | null
          is_active?: boolean | null
          segment?: string | null
          sort_order?: number | null
          sub_category?: string | null
          unit_of_measurement?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          category?: string | null
          charge_code?: number | null
          charge_display_name?: string | null
          charge_name?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string | null
          is_active?: boolean | null
          segment?: string | null
          sort_order?: number | null
          sub_category?: string | null
          unit_of_measurement?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      charge_template_charge_taxes: {
        Row: {
          charge_id: string
          id: string
          override_rate: number | null
          tax_type_id: string
        }
        Insert: {
          charge_id: string
          id?: string
          override_rate?: number | null
          tax_type_id: string
        }
        Update: {
          charge_id?: string
          id?: string
          override_rate?: number | null
          tax_type_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_template_charge_taxes_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "charge_template_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_charge_taxes_tax_type_id_fkey"
            columns: ["tax_type_id"]
            isOneToOne: false
            referencedRelation: "tax_types"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_template_charges: {
        Row: {
          amount: number
          base_charge_code_ids: string[] | null
          charge_code_id: string | null
          created_at: string
          currency: string
          description: string | null
          id: string
          sort_order: number
          template_id: string
          uom: string
          updated_at: string
        }
        Insert: {
          amount: number
          base_charge_code_ids?: string[] | null
          charge_code_id?: string | null
          created_at?: string
          currency: string
          description?: string | null
          id?: string
          sort_order?: number
          template_id: string
          uom: string
          updated_at?: string
        }
        Update: {
          amount?: number
          base_charge_code_ids?: string[] | null
          charge_code_id?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          id?: string
          sort_order?: number
          template_id?: string
          uom?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_template_charges_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_charges_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_charges_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_template_container_sizes: {
        Row: {
          container_size_id: string
          id: string
          template_id: string
        }
        Insert: {
          container_size_id: string
          id?: string
          template_id: string
        }
        Update: {
          container_size_id?: string
          id?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_template_container_sizes_container_size_id_fkey"
            columns: ["container_size_id"]
            isOneToOne: false
            referencedRelation: "container_sizes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_container_sizes_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_container_sizes_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_template_container_types: {
        Row: {
          container_type_id: string
          id: string
          template_id: string
        }
        Insert: {
          container_type_id: string
          id?: string
          template_id: string
        }
        Update: {
          container_type_id?: string
          id?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_template_container_types_container_type_id_fkey"
            columns: ["container_type_id"]
            isOneToOne: false
            referencedRelation: "container_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_container_types_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_container_types_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_template_destination_countries: {
        Row: {
          country_code: string
          created_at: string
          id: string
          template_id: string
        }
        Insert: {
          country_code: string
          created_at?: string
          id?: string
          template_id: string
        }
        Update: {
          country_code?: string
          created_at?: string
          id?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_template_destination_countries_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["country_code"]
          },
          {
            foreignKeyName: "charge_template_destination_countries_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_destination_countries_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_template_destinations: {
        Row: {
          created_at: string
          id: string
          location_code: string
          template_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          location_code: string
          template_id: string
        }
        Update: {
          created_at?: string
          id?: string
          location_code?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_template_destinations_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_destinations_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_template_deviations: {
        Row: {
          acknowledged_at: string
          acknowledged_by: string | null
          acknowledgment_reason: string | null
          charge_code_id: string | null
          created_at: string
          deviation_type: string
          id: string
          parent_charge_snapshot: Json | null
          parent_template_id: string | null
          template_id: string
        }
        Insert: {
          acknowledged_at?: string
          acknowledged_by?: string | null
          acknowledgment_reason?: string | null
          charge_code_id?: string | null
          created_at?: string
          deviation_type: string
          id?: string
          parent_charge_snapshot?: Json | null
          parent_template_id?: string | null
          template_id: string
        }
        Update: {
          acknowledged_at?: string
          acknowledged_by?: string | null
          acknowledgment_reason?: string | null
          charge_code_id?: string | null
          created_at?: string
          deviation_type?: string
          id?: string
          parent_charge_snapshot?: Json | null
          parent_template_id?: string | null
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_template_deviations_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_deviations_parent_template_id_fkey"
            columns: ["parent_template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_deviations_parent_template_id_fkey"
            columns: ["parent_template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_deviations_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_deviations_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_template_origin_countries: {
        Row: {
          country_code: string
          created_at: string
          id: string
          template_id: string
        }
        Insert: {
          country_code: string
          created_at?: string
          id?: string
          template_id: string
        }
        Update: {
          country_code?: string
          created_at?: string
          id?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_template_origin_countries_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["country_code"]
          },
          {
            foreignKeyName: "charge_template_origin_countries_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_origin_countries_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_template_origins: {
        Row: {
          created_at: string
          id: string
          location_code: string
          template_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          location_code: string
          template_id: string
        }
        Update: {
          created_at?: string
          id?: string
          location_code?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_template_origins_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_origins_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_template_pods: {
        Row: {
          created_at: string
          id: string
          port_code: string
          template_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          port_code: string
          template_id: string
        }
        Update: {
          created_at?: string
          id?: string
          port_code?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_template_pods_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_pods_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_template_pols: {
        Row: {
          created_at: string
          id: string
          port_code: string
          template_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          port_code: string
          template_id: string
        }
        Update: {
          created_at?: string
          id?: string
          port_code?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charge_template_pols_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_pols_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_template_transport_modes: {
        Row: {
          id: string
          template_id: string
          transport_mode: Database["public"]["Enums"]["transport_mode"]
        }
        Insert: {
          id?: string
          template_id: string
          transport_mode: Database["public"]["Enums"]["transport_mode"]
        }
        Update: {
          id?: string
          template_id?: string
          transport_mode?: Database["public"]["Enums"]["transport_mode"]
        }
        Relationships: [
          {
            foreignKeyName: "charge_template_transport_modes_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_transport_modes_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_template_versions: {
        Row: {
          change_summary: string | null
          created_at: string
          created_by: string | null
          id: string
          snapshot: Json
          template_id: string
          version_number: number
        }
        Insert: {
          change_summary?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          snapshot: Json
          template_id: string
          version_number: number
        }
        Update: {
          change_summary?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          snapshot?: Json
          template_id?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "charge_template_versions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_template_versions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_templates: {
        Row: {
          container_size_id: string | null
          container_type_id: string | null
          created_at: string
          created_by: string | null
          destination_country_code: string | null
          destination_location_code: string | null
          id: string
          is_active: boolean
          lsp_account_id: string
          name: string
          origin_country_code: string | null
          origin_location_code: string | null
          pod_code: string | null
          pol_code: string | null
          publish_status: string
          published_at: string | null
          published_by: string | null
          transport_mode: Database["public"]["Enums"]["transport_mode"]
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          container_size_id?: string | null
          container_type_id?: string | null
          created_at?: string
          created_by?: string | null
          destination_country_code?: string | null
          destination_location_code?: string | null
          id?: string
          is_active?: boolean
          lsp_account_id: string
          name: string
          origin_country_code?: string | null
          origin_location_code?: string | null
          pod_code?: string | null
          pol_code?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          transport_mode: Database["public"]["Enums"]["transport_mode"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          container_size_id?: string | null
          container_type_id?: string | null
          created_at?: string
          created_by?: string | null
          destination_country_code?: string | null
          destination_location_code?: string | null
          id?: string
          is_active?: boolean
          lsp_account_id?: string
          name?: string
          origin_country_code?: string | null
          origin_location_code?: string | null
          pod_code?: string | null
          pol_code?: string | null
          publish_status?: string
          published_at?: string | null
          published_by?: string | null
          transport_mode?: Database["public"]["Enums"]["transport_mode"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "charge_templates_container_size_id_fkey"
            columns: ["container_size_id"]
            isOneToOne: false
            referencedRelation: "container_sizes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_templates_container_type_id_fkey"
            columns: ["container_type_id"]
            isOneToOne: false
            referencedRelation: "container_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_templates_destination_country_code_fkey"
            columns: ["destination_country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["country_code"]
          },
          {
            foreignKeyName: "charge_templates_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_templates_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "charge_templates_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_templates_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_templates_origin_country_code_fkey"
            columns: ["origin_country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["country_code"]
          },
        ]
      }
      config: {
        Row: {
          billing_provider: Database["public"]["Enums"]["billing_provider"]
          enable_account_billing: boolean
          enable_team_account_billing: boolean
          enable_team_accounts: boolean
        }
        Insert: {
          billing_provider?: Database["public"]["Enums"]["billing_provider"]
          enable_account_billing?: boolean
          enable_team_account_billing?: boolean
          enable_team_accounts?: boolean
        }
        Update: {
          billing_provider?: Database["public"]["Enums"]["billing_provider"]
          enable_account_billing?: boolean
          enable_team_account_billing?: boolean
          enable_team_accounts?: boolean
        }
        Relationships: []
      }
      container_sizes: {
        Row: {
          created_at: string | null
          created_by: string | null
          description: string
          height_feet: number | null
          id: string
          is_active: boolean | null
          length_feet: number | null
          size_code: string
          teu_factor: number | null
          updated_at: string | null
          updated_by: string | null
          width_feet: number | null
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          description: string
          height_feet?: number | null
          id?: string
          is_active?: boolean | null
          length_feet?: number | null
          size_code: string
          teu_factor?: number | null
          updated_at?: string | null
          updated_by?: string | null
          width_feet?: number | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          description?: string
          height_feet?: number | null
          id?: string
          is_active?: boolean | null
          length_feet?: number | null
          size_code?: string
          teu_factor?: number | null
          updated_at?: string | null
          updated_by?: string | null
          width_feet?: number | null
        }
        Relationships: []
      }
      container_types: {
        Row: {
          container_type: Database["public"]["Enums"]["container_type"]
          description: string | null
          id: string
          last_modified: string
        }
        Insert: {
          container_type: Database["public"]["Enums"]["container_type"]
          description?: string | null
          id?: string
          last_modified?: string
        }
        Update: {
          container_type?: Database["public"]["Enums"]["container_type"]
          description?: string | null
          id?: string
          last_modified?: string
        }
        Relationships: []
      }
      countries: {
        Row: {
          country_code: string
          country_name: string
          id: string
          last_modified: string
        }
        Insert: {
          country_code: string
          country_name: string
          id?: string
          last_modified?: string
        }
        Update: {
          country_code?: string
          country_name?: string
          id?: string
          last_modified?: string
        }
        Relationships: []
      }
      currencies: {
        Row: {
          currency_code: string
          description: string | null
          id: string
          last_modified: string
        }
        Insert: {
          currency_code: string
          description?: string | null
          id?: string
          last_modified?: string
        }
        Update: {
          currency_code?: string
          description?: string | null
          id?: string
          last_modified?: string
        }
        Relationships: []
      }
      customer_activities: {
        Row: {
          activity_type: string
          created_at: string
          created_by: string | null
          customer_account_id: string
          customer_relationship_id: string | null
          description: string | null
          id: string
          lsp_account_id: string
          metadata: Json | null
          title: string
        }
        Insert: {
          activity_type: string
          created_at?: string
          created_by?: string | null
          customer_account_id: string
          customer_relationship_id?: string | null
          description?: string | null
          id?: string
          lsp_account_id: string
          metadata?: Json | null
          title: string
        }
        Update: {
          activity_type?: string
          created_at?: string
          created_by?: string | null
          customer_account_id?: string
          customer_relationship_id?: string | null
          description?: string | null
          id?: string
          lsp_account_id?: string
          metadata?: Json | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_activities_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "customer_activities_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_customer_relationship_id_fkey"
            columns: ["customer_relationship_id"]
            isOneToOne: false
            referencedRelation: "customer_relationships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_customer_relationship_id_fkey"
            columns: ["customer_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_customers_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "customer_activities_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_activities_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_email_preferences: {
        Row: {
          account_id: string
          additional_recipients: string[] | null
          created_at: string | null
          custom_subject: string | null
          custom_template: string | null
          email_sequence_id: string | null
          id: string
          is_enabled: boolean | null
          metadata: Json | null
          reply_to_email: string | null
          updated_at: string | null
        }
        Insert: {
          account_id: string
          additional_recipients?: string[] | null
          created_at?: string | null
          custom_subject?: string | null
          custom_template?: string | null
          email_sequence_id?: string | null
          id?: string
          is_enabled?: boolean | null
          metadata?: Json | null
          reply_to_email?: string | null
          updated_at?: string | null
        }
        Update: {
          account_id?: string
          additional_recipients?: string[] | null
          created_at?: string | null
          custom_subject?: string | null
          custom_template?: string | null
          email_sequence_id?: string | null
          id?: string
          is_enabled?: boolean | null
          metadata?: Json | null
          reply_to_email?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_email_preferences_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_email_preferences_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "customer_email_preferences_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_email_preferences_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_email_preferences_email_sequence_id_fkey"
            columns: ["email_sequence_id"]
            isOneToOne: false
            referencedRelation: "usage_email_sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_invitations: {
        Row: {
          created_at: string
          created_by: string | null
          customer_account_id: string | null
          customer_email: string
          customer_name: string
          expires_at: string
          id: string
          invitation_message: string | null
          invitation_token: string
          lsp_account_id: string
          responded_at: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_account_id?: string | null
          customer_email: string
          customer_name: string
          expires_at?: string
          id?: string
          invitation_message?: string | null
          invitation_token?: string
          lsp_account_id: string
          responded_at?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_account_id?: string | null
          customer_email?: string
          customer_name?: string
          expires_at?: string
          id?: string
          invitation_message?: string | null
          invitation_token?: string
          lsp_account_id?: string
          responded_at?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_invitations_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_invitations_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "customer_invitations_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_invitations_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_invitations_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_invitations_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "customer_invitations_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_invitations_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_relationships: {
        Row: {
          created_at: string
          created_by: string | null
          customer_account_id: string
          customer_category: string | null
          customer_code: string
          customer_data: Json | null
          customer_name: string
          customer_status: string
          customer_tier: string | null
          id: string
          lsp_account_id: string
          primary_contact_email: string | null
          primary_contact_name: string | null
          primary_contact_phone: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_account_id: string
          customer_category?: string | null
          customer_code: string
          customer_data?: Json | null
          customer_name: string
          customer_status?: string
          customer_tier?: string | null
          id?: string
          lsp_account_id: string
          primary_contact_email?: string | null
          primary_contact_name?: string | null
          primary_contact_phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_account_id?: string
          customer_category?: string | null
          customer_code?: string
          customer_data?: Json | null
          customer_name?: string
          customer_status?: string
          customer_tier?: string | null
          id?: string
          lsp_account_id?: string
          primary_contact_email?: string | null
          primary_contact_name?: string | null
          primary_contact_phone?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_relationships_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_relationships_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "customer_relationships_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_relationships_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_relationships_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_relationships_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "customer_relationships_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_relationships_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      dashboard_widgets: {
        Row: {
          allowed_account_types: string[] | null
          allowed_roles: string[] | null
          category: string
          config_schema: Json | null
          created_at: string | null
          data_source: string | null
          default_size: string | null
          id: string
          is_active: boolean | null
          is_default: boolean | null
          min_tier_level: number | null
          refresh_interval: number | null
          sort_order: number | null
          widget_code: string
          widget_description: string | null
          widget_name: string
          widget_type: string
        }
        Insert: {
          allowed_account_types?: string[] | null
          allowed_roles?: string[] | null
          category: string
          config_schema?: Json | null
          created_at?: string | null
          data_source?: string | null
          default_size?: string | null
          id?: string
          is_active?: boolean | null
          is_default?: boolean | null
          min_tier_level?: number | null
          refresh_interval?: number | null
          sort_order?: number | null
          widget_code: string
          widget_description?: string | null
          widget_name: string
          widget_type: string
        }
        Update: {
          allowed_account_types?: string[] | null
          allowed_roles?: string[] | null
          category?: string
          config_schema?: Json | null
          created_at?: string | null
          data_source?: string | null
          default_size?: string | null
          id?: string
          is_active?: boolean | null
          is_default?: boolean | null
          min_tier_level?: number | null
          refresh_interval?: number | null
          sort_order?: number | null
          widget_code?: string
          widget_description?: string | null
          widget_name?: string
          widget_type?: string
        }
        Relationships: []
      }
      discrepancy_resolutions: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          impact_amount: number
          invoice_id: string
          line_item_id: string
          resolution_notes: string | null
          resolution_type: string
          resolved_rate: number | null
          status: string
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          impact_amount?: number
          invoice_id: string
          line_item_id: string
          resolution_notes?: string | null
          resolution_type: string
          resolved_rate?: number | null
          status?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          impact_amount?: number
          invoice_id?: string
          line_item_id?: string
          resolution_notes?: string | null
          resolution_type?: string
          resolved_rate?: number | null
          status?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "discrepancy_resolutions_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discrepancy_resolutions_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discrepancy_resolutions_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discrepancy_resolutions_line_item_id_fkey"
            columns: ["line_item_id"]
            isOneToOne: false
            referencedRelation: "invoice_line_items"
            referencedColumns: ["id"]
          },
        ]
      }
      email_attachments: {
        Row: {
          created_at: string
          file_name: string
          id: string
          incoming_email_id: string
          mime_type: string
          size_bytes: number
          storage_path: string
        }
        Insert: {
          created_at?: string
          file_name: string
          id?: string
          incoming_email_id: string
          mime_type: string
          size_bytes: number
          storage_path: string
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          incoming_email_id?: string
          mime_type?: string
          size_bytes?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_attachments_incoming_email_id_fkey"
            columns: ["incoming_email_id"]
            isOneToOne: false
            referencedRelation: "incoming_emails"
            referencedColumns: ["id"]
          },
        ]
      }
      email_queue: {
        Row: {
          body: string
          created_at: string | null
          error_message: string | null
          from_email: string | null
          id: string
          max_retries: number | null
          retry_count: number | null
          sent_at: string | null
          status: string | null
          subject: string
          template_data: Json | null
          template_id: string | null
          to_email: string
          updated_at: string | null
        }
        Insert: {
          body: string
          created_at?: string | null
          error_message?: string | null
          from_email?: string | null
          id?: string
          max_retries?: number | null
          retry_count?: number | null
          sent_at?: string | null
          status?: string | null
          subject: string
          template_data?: Json | null
          template_id?: string | null
          to_email: string
          updated_at?: string | null
        }
        Update: {
          body?: string
          created_at?: string | null
          error_message?: string | null
          from_email?: string | null
          id?: string
          max_retries?: number | null
          retry_count?: number | null
          sent_at?: string | null
          status?: string | null
          subject?: string
          template_data?: Json | null
          template_id?: string | null
          to_email?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      email_sequence_steps: {
        Row: {
          body_template: string
          created_at: string | null
          delay_hours: number
          email_template: string
          id: string
          sequence_id: string | null
          step_number: number
          subject_template: string
        }
        Insert: {
          body_template: string
          created_at?: string | null
          delay_hours: number
          email_template: string
          id?: string
          sequence_id?: string | null
          step_number: number
          subject_template: string
        }
        Update: {
          body_template?: string
          created_at?: string | null
          delay_hours?: number
          email_template?: string
          id?: string
          sequence_id?: string | null
          step_number?: number
          subject_template?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_sequence_steps_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "email_sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      email_sequences: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          is_active: boolean | null
          sequence_key: string
          sequence_name: string
        }
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          sequence_key: string
          sequence_name: string
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          sequence_key?: string
          sequence_name?: string
        }
        Relationships: []
      }
      email_settings: {
        Row: {
          account_id: string
          allowed_senders: string[] | null
          auto_process: boolean
          created_at: string
          created_by: string | null
          email_address: string
          id: string
          is_active: boolean
          last_processed: string | null
          updated_by: string | null
        }
        Insert: {
          account_id: string
          allowed_senders?: string[] | null
          auto_process?: boolean
          created_at?: string
          created_by?: string | null
          email_address: string
          id?: string
          is_active?: boolean
          last_processed?: string | null
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          allowed_senders?: string[] | null
          auto_process?: boolean
          created_at?: string
          created_by?: string | null
          email_address?: string
          id?: string
          is_active?: boolean
          last_processed?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_settings_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_settings_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "email_settings_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_settings_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      event_trigger_types: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          event_type_code: string
          event_type_name: string
          id: string
          is_active: boolean
          is_externally_reported: boolean
          milestone_ref: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          event_type_code: string
          event_type_name: string
          id?: string
          is_active?: boolean
          is_externally_reported?: boolean
          milestone_ref?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          event_type_code?: string
          event_type_name?: string
          id?: string
          is_active?: boolean
          is_externally_reported?: boolean
          milestone_ref?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      exchange_rates: {
        Row: {
          base_currency: string
          created_at: string | null
          id: string
          rate: number
          rate_date: string
          source: string | null
          target_currency: string
          updated_at: string | null
        }
        Insert: {
          base_currency: string
          created_at?: string | null
          id?: string
          rate: number
          rate_date: string
          source?: string | null
          target_currency: string
          updated_at?: string | null
        }
        Update: {
          base_currency?: string
          created_at?: string | null
          id?: string
          rate?: number
          rate_date?: string
          source?: string | null
          target_currency?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      inco_terms: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          incoterm: string
          incoterm_code: string
          is_active: boolean | null
          last_modified: string
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          incoterm: string
          incoterm_code: string
          is_active?: boolean | null
          last_modified?: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          incoterm?: string
          incoterm_code?: string
          is_active?: boolean | null
          last_modified?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      incoming_emails: {
        Row: {
          account_id: string | null
          body_html: string | null
          body_text: string | null
          created_at: string
          entity_type: string
          error_message: string | null
          headers: Json | null
          id: string
          processed_at: string | null
          received_at: string
          recipient: string | null
          retry_count: number
          sender: string | null
          status: Database["public"]["Enums"]["email_status"]
          subject: string | null
          updated_at: string
        }
        Insert: {
          account_id?: string | null
          body_html?: string | null
          body_text?: string | null
          created_at?: string
          entity_type?: string
          error_message?: string | null
          headers?: Json | null
          id?: string
          processed_at?: string | null
          received_at?: string
          recipient?: string | null
          retry_count?: number
          sender?: string | null
          status?: Database["public"]["Enums"]["email_status"]
          subject?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          body_html?: string | null
          body_text?: string | null
          created_at?: string
          entity_type?: string
          error_message?: string | null
          headers?: Json | null
          id?: string
          processed_at?: string | null
          received_at?: string
          recipient?: string | null
          retry_count?: number
          sender?: string | null
          status?: Database["public"]["Enums"]["email_status"]
          subject?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "incoming_emails_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incoming_emails_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "incoming_emails_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incoming_emails_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          account_id: string
          created_at: string
          email: string
          expires_at: string
          id: number
          invitation_type: string | null
          invite_token: string
          invited_by: string
          metadata: Json | null
          role: string | null
          updated_at: string
        }
        Insert: {
          account_id: string
          created_at?: string
          email: string
          expires_at?: string
          id?: number
          invitation_type?: string | null
          invite_token: string
          invited_by: string
          metadata?: Json | null
          role?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: number
          invitation_type?: string | null
          invite_token?: string
          invited_by?: string
          metadata?: Json | null
          role?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invitations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_role_fkey"
            columns: ["role"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["name"]
          },
        ]
      }
      invoice_approval_audit: {
        Row: {
          account_id: string
          action: string
          action_at: string | null
          action_by: string | null
          comments: string | null
          id: string
          invoice_id: string
          ip_address: unknown
          metadata: Json | null
          new_status: string | null
          previous_status: string | null
          user_agent: string | null
        }
        Insert: {
          account_id: string
          action: string
          action_at?: string | null
          action_by?: string | null
          comments?: string | null
          id?: string
          invoice_id: string
          ip_address?: unknown
          metadata?: Json | null
          new_status?: string | null
          previous_status?: string | null
          user_agent?: string | null
        }
        Update: {
          account_id?: string
          action?: string
          action_at?: string | null
          action_by?: string | null
          comments?: string | null
          id?: string
          invoice_id?: string
          ip_address?: unknown
          metadata?: Json | null
          new_status?: string | null
          previous_status?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_approval_audit_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_audit_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoice_approval_audit_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_audit_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_audit_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_audit_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_audit_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_approval_requests: {
        Row: {
          account_id: string
          approval_context: Json
          approval_type: string
          approver_email: string
          approver_name: string | null
          approver_user_id: string | null
          created_at: string
          id: string
          invoice_id: string
          is_team_member: boolean
          magic_token: string | null
          message: string | null
          requested_at: string
          requested_by: string | null
          responded_at: string | null
          response_notes: string | null
          status: string | null
          token_expires_at: string | null
          updated_at: string
        }
        Insert: {
          account_id: string
          approval_context: Json
          approval_type: string
          approver_email: string
          approver_name?: string | null
          approver_user_id?: string | null
          created_at?: string
          id?: string
          invoice_id: string
          is_team_member?: boolean
          magic_token?: string | null
          message?: string | null
          requested_at?: string
          requested_by?: string | null
          responded_at?: string | null
          response_notes?: string | null
          status?: string | null
          token_expires_at?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string
          approval_context?: Json
          approval_type?: string
          approver_email?: string
          approver_name?: string | null
          approver_user_id?: string | null
          created_at?: string
          id?: string
          invoice_id?: string
          is_team_member?: boolean
          magic_token?: string | null
          message?: string | null
          requested_at?: string
          requested_by?: string | null
          responded_at?: string | null
          response_notes?: string | null
          status?: string | null
          token_expires_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_approval_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoice_approval_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_requests_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_requests_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_requests_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_approval_tokens: {
        Row: {
          account_id: string
          approver_email: string
          created_at: string | null
          created_by: string | null
          expires_at: string
          id: string
          invoice_id: string
          token: string
          used_at: string | null
          used_by: string | null
        }
        Insert: {
          account_id: string
          approver_email: string
          created_at?: string | null
          created_by?: string | null
          expires_at?: string
          id?: string
          invoice_id: string
          token?: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          account_id?: string
          approver_email?: string
          created_at?: string | null
          created_by?: string | null
          expires_at?: string
          id?: string
          invoice_id?: string
          token?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_approval_tokens_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_tokens_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoice_approval_tokens_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_tokens_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_tokens_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_tokens_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_approval_tokens_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_audit_trail: {
        Row: {
          action: string
          changed_data: Json | null
          description: string | null
          id: string
          invoice_id: string
          is_user_correction: boolean
          record_id: string
          table_name: string
          timestamp: string
          user_id: string | null
        }
        Insert: {
          action: string
          changed_data?: Json | null
          description?: string | null
          id?: string
          invoice_id: string
          is_user_correction?: boolean
          record_id: string
          table_name: string
          timestamp?: string
          user_id?: string | null
        }
        Update: {
          action?: string
          changed_data?: Json | null
          description?: string | null
          id?: string
          invoice_id?: string
          is_user_correction?: boolean
          record_id?: string
          table_name?: string
          timestamp?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_audit_trail_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_audit_trail_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_audit_trail_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_chain_tracking: {
        Row: {
          account_id: string
          account_name: string
          account_type: string
          chain_level: number
          created_at: string
          id: string
          invoice_id: string
          marked_up_amount: number | null
          markup_percentage: number | null
          markup_type: string | null
          original_amount: number | null
          parent_invoice_id: string | null
          root_invoice_id: string
        }
        Insert: {
          account_id: string
          account_name: string
          account_type: string
          chain_level?: number
          created_at?: string
          id?: string
          invoice_id: string
          marked_up_amount?: number | null
          markup_percentage?: number | null
          markup_type?: string | null
          original_amount?: number | null
          parent_invoice_id?: string | null
          root_invoice_id: string
        }
        Update: {
          account_id?: string
          account_name?: string
          account_type?: string
          chain_level?: number
          created_at?: string
          id?: string
          invoice_id?: string
          marked_up_amount?: number | null
          markup_percentage?: number | null
          markup_type?: string | null
          original_amount?: number | null
          parent_invoice_id?: string | null
          root_invoice_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_chain_tracking_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_chain_tracking_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoice_chain_tracking_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_chain_tracking_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_chain_tracking_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_chain_tracking_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_chain_tracking_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_chain_tracking_parent_invoice_id_fkey"
            columns: ["parent_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_chain_tracking_parent_invoice_id_fkey"
            columns: ["parent_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_chain_tracking_parent_invoice_id_fkey"
            columns: ["parent_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_chain_tracking_root_invoice_id_fkey"
            columns: ["root_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_chain_tracking_root_invoice_id_fkey"
            columns: ["root_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_chain_tracking_root_invoice_id_fkey"
            columns: ["root_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_comments: {
        Row: {
          assignee_account_id: string | null
          assignee_user_id: string | null
          comment_type: string
          content: string
          created_at: string
          created_by: string | null
          due_date: string | null
          id: string
          invoice_id: string
          is_action_item: boolean
          is_pinned: boolean
          line_item_id: string | null
          parent_comment_id: string | null
          resolved_at: string | null
          resolved_by: string | null
          task_category_id: string | null
          task_status: Database["public"]["Enums"]["task_status"] | null
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          assignee_account_id?: string | null
          assignee_user_id?: string | null
          comment_type: string
          content: string
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          invoice_id: string
          is_action_item?: boolean
          is_pinned?: boolean
          line_item_id?: string | null
          parent_comment_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          task_category_id?: string | null
          task_status?: Database["public"]["Enums"]["task_status"] | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          assignee_account_id?: string | null
          assignee_user_id?: string | null
          comment_type?: string
          content?: string
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          id?: string
          invoice_id?: string
          is_action_item?: boolean
          is_pinned?: boolean
          line_item_id?: string | null
          parent_comment_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          task_category_id?: string | null
          task_status?: Database["public"]["Enums"]["task_status"] | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_comments_assignee_account_id_fkey"
            columns: ["assignee_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_comments_assignee_account_id_fkey"
            columns: ["assignee_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoice_comments_assignee_account_id_fkey"
            columns: ["assignee_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_comments_assignee_account_id_fkey"
            columns: ["assignee_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_comments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_comments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_comments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_comments_line_item_id_fkey"
            columns: ["line_item_id"]
            isOneToOne: false
            referencedRelation: "invoice_line_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_comments_parent_comment_id_fkey"
            columns: ["parent_comment_id"]
            isOneToOne: false
            referencedRelation: "invoice_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_comments_task_category_id_fkey"
            columns: ["task_category_id"]
            isOneToOne: false
            referencedRelation: "task_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_line_items: {
        Row: {
          activity_id: string | null
          charge_code_id: string | null
          container_size_id: string | null
          created_at: string
          currency_id: string | null
          description: string | null
          destination_location: string | null
          id: string
          invoice_id: string
          last_modified: string
          line_number: number
          origin_location: string | null
          port_of_discharge: string | null
          port_of_loading: string | null
          quantity: number | null
          rate: number | null
          service_scope: string | null
          service_type_id: string | null
          total_amount: number | null
          unit_of_measurement_id: string | null
          unit_rate: number | null
          uom: string | null
        }
        Insert: {
          activity_id?: string | null
          charge_code_id?: string | null
          container_size_id?: string | null
          created_at?: string
          currency_id?: string | null
          description?: string | null
          destination_location?: string | null
          id?: string
          invoice_id: string
          last_modified?: string
          line_number: number
          origin_location?: string | null
          port_of_discharge?: string | null
          port_of_loading?: string | null
          quantity?: number | null
          rate?: number | null
          service_scope?: string | null
          service_type_id?: string | null
          total_amount?: number | null
          unit_of_measurement_id?: string | null
          unit_rate?: number | null
          uom?: string | null
        }
        Update: {
          activity_id?: string | null
          charge_code_id?: string | null
          container_size_id?: string | null
          created_at?: string
          currency_id?: string | null
          description?: string | null
          destination_location?: string | null
          id?: string
          invoice_id?: string
          last_modified?: string
          line_number?: number
          origin_location?: string | null
          port_of_discharge?: string | null
          port_of_loading?: string | null
          quantity?: number | null
          rate?: number | null
          service_scope?: string | null
          service_type_id?: string | null
          total_amount?: number | null
          unit_of_measurement_id?: string | null
          unit_rate?: number | null
          uom?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_line_items_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_items_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_items_currency_id_fkey"
            columns: ["currency_id"]
            isOneToOne: false
            referencedRelation: "currencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_items_service_type_id_fkey"
            columns: ["service_type_id"]
            isOneToOne: false
            referencedRelation: "service_types"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_validation_results: {
        Row: {
          account_id: string
          created_at: string | null
          created_by: string | null
          error_message: string | null
          expected_total_amount: number | null
          id: string
          invoice_id: string
          invoice_total_amount: number | null
          last_validation_attempt_at: string | null
          matched_line_items: number | null
          next_retry_after: string | null
          overall_confidence_score: number | null
          resolution_completed_at: string | null
          resolved_by: string | null
          total_discrepancies: number | null
          total_line_items: number | null
          total_overcharge_amount: number | null
          total_savings_amount: number | null
          total_undercharge_amount: number | null
          unmatched_line_items: number | null
          updated_at: string | null
          updated_by: string | null
          validation_attempts: number | null
          validation_completed_at: string | null
          validation_duration_ms: number | null
          validation_method: string | null
          validation_notes: string | null
          validation_started_at: string | null
          validation_status: string
        }
        Insert: {
          account_id: string
          created_at?: string | null
          created_by?: string | null
          error_message?: string | null
          expected_total_amount?: number | null
          id?: string
          invoice_id: string
          invoice_total_amount?: number | null
          last_validation_attempt_at?: string | null
          matched_line_items?: number | null
          next_retry_after?: string | null
          overall_confidence_score?: number | null
          resolution_completed_at?: string | null
          resolved_by?: string | null
          total_discrepancies?: number | null
          total_line_items?: number | null
          total_overcharge_amount?: number | null
          total_savings_amount?: number | null
          total_undercharge_amount?: number | null
          unmatched_line_items?: number | null
          updated_at?: string | null
          updated_by?: string | null
          validation_attempts?: number | null
          validation_completed_at?: string | null
          validation_duration_ms?: number | null
          validation_method?: string | null
          validation_notes?: string | null
          validation_started_at?: string | null
          validation_status?: string
        }
        Update: {
          account_id?: string
          created_at?: string | null
          created_by?: string | null
          error_message?: string | null
          expected_total_amount?: number | null
          id?: string
          invoice_id?: string
          invoice_total_amount?: number | null
          last_validation_attempt_at?: string | null
          matched_line_items?: number | null
          next_retry_after?: string | null
          overall_confidence_score?: number | null
          resolution_completed_at?: string | null
          resolved_by?: string | null
          total_discrepancies?: number | null
          total_line_items?: number | null
          total_overcharge_amount?: number | null
          total_savings_amount?: number | null
          total_undercharge_amount?: number | null
          unmatched_line_items?: number | null
          updated_at?: string | null
          updated_by?: string | null
          validation_attempts?: number | null
          validation_completed_at?: string | null
          validation_duration_ms?: number | null
          validation_method?: string | null
          validation_notes?: string | null
          validation_started_at?: string | null
          validation_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_validation_results_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validation_results_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoice_validation_results_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validation_results_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validation_results_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: true
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validation_results_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: true
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validation_results_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: true
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_validations: {
        Row: {
          amount_difference: number | null
          approval_notes: string | null
          approved_rate: number | null
          created_at: string
          discrepancy_type:
            | Database["public"]["Enums"]["discrepancy_type"]
            | null
          expected_amount: number | null
          expected_rate: number | null
          id: string
          invoice_id: string
          invoiced_amount: number | null
          invoiced_rate: number | null
          is_discrepancy: boolean
          last_modified: string
          line_item_id: string
          rate_card_id: string | null
          rate_difference: number | null
          reviewed_at: string | null
          reviewed_by: string | null
          validation_notes: string | null
        }
        Insert: {
          amount_difference?: number | null
          approval_notes?: string | null
          approved_rate?: number | null
          created_at?: string
          discrepancy_type?:
            | Database["public"]["Enums"]["discrepancy_type"]
            | null
          expected_amount?: number | null
          expected_rate?: number | null
          id?: string
          invoice_id: string
          invoiced_amount?: number | null
          invoiced_rate?: number | null
          is_discrepancy?: boolean
          last_modified?: string
          line_item_id: string
          rate_card_id?: string | null
          rate_difference?: number | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          validation_notes?: string | null
        }
        Update: {
          amount_difference?: number | null
          approval_notes?: string | null
          approved_rate?: number | null
          created_at?: string
          discrepancy_type?:
            | Database["public"]["Enums"]["discrepancy_type"]
            | null
          expected_amount?: number | null
          expected_rate?: number | null
          id?: string
          invoice_id?: string
          invoiced_amount?: number | null
          invoiced_rate?: number | null
          is_discrepancy?: boolean
          last_modified?: string
          line_item_id?: string
          rate_card_id?: string | null
          rate_difference?: number | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          validation_notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_validations_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validations_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validations_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validations_line_item_id_fkey"
            columns: ["line_item_id"]
            isOneToOne: false
            referencedRelation: "invoice_line_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validations_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "invoice_validations_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validations_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validations_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validations_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validations_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validations_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validations_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "invoice_validations_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validations_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          account_id: string
          approval_comments: string | null
          approval_status: string | null
          approved_at: string | null
          approved_by: string | null
          awb_number: string | null
          bol_date: string | null
          bol_number: string | null
          booking_date: string | null
          carrier_id: string | null
          created_at: string
          created_by: string | null
          currency_id: string | null
          due_date: string | null
          email_received_at: string | null
          email_sender: string | null
          email_subject: string | null
          extracted_data: Json | null
          file_name: string | null
          file_path: string | null
          file_size: number | null
          file_type: string | null
          id: string
          invoice_date: string | null
          invoice_number: string | null
          is_partner_invoice: boolean | null
          is_subcontractor_invoice: boolean | null
          last_modified: string
          marked_up_amount: number | null
          markup_percentage: number | null
          markup_type: string | null
          organization_id: string | null
          original_amount: number | null
          parent_invoice_id: string | null
          partner_relationship_id: string | null
          processing_notes: string | null
          received_date: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          subcontractor_account_id: string | null
          subcontractor_relationship_id: string | null
          total_amount: number | null
          updated_at: string | null
          updated_by: string | null
          vendor_account_id: string | null
        }
        Insert: {
          account_id: string
          approval_comments?: string | null
          approval_status?: string | null
          approved_at?: string | null
          approved_by?: string | null
          awb_number?: string | null
          bol_date?: string | null
          bol_number?: string | null
          booking_date?: string | null
          carrier_id?: string | null
          created_at?: string
          created_by?: string | null
          currency_id?: string | null
          due_date?: string | null
          email_received_at?: string | null
          email_sender?: string | null
          email_subject?: string | null
          extracted_data?: Json | null
          file_name?: string | null
          file_path?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          invoice_date?: string | null
          invoice_number?: string | null
          is_partner_invoice?: boolean | null
          is_subcontractor_invoice?: boolean | null
          last_modified?: string
          marked_up_amount?: number | null
          markup_percentage?: number | null
          markup_type?: string | null
          organization_id?: string | null
          original_amount?: number | null
          parent_invoice_id?: string | null
          partner_relationship_id?: string | null
          processing_notes?: string | null
          received_date?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          subcontractor_account_id?: string | null
          subcontractor_relationship_id?: string | null
          total_amount?: number | null
          updated_at?: string | null
          updated_by?: string | null
          vendor_account_id?: string | null
        }
        Update: {
          account_id?: string
          approval_comments?: string | null
          approval_status?: string | null
          approved_at?: string | null
          approved_by?: string | null
          awb_number?: string | null
          bol_date?: string | null
          bol_number?: string | null
          booking_date?: string | null
          carrier_id?: string | null
          created_at?: string
          created_by?: string | null
          currency_id?: string | null
          due_date?: string | null
          email_received_at?: string | null
          email_sender?: string | null
          email_subject?: string | null
          extracted_data?: Json | null
          file_name?: string | null
          file_path?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          invoice_date?: string | null
          invoice_number?: string | null
          is_partner_invoice?: boolean | null
          is_subcontractor_invoice?: boolean | null
          last_modified?: string
          marked_up_amount?: number | null
          markup_percentage?: number | null
          markup_type?: string | null
          organization_id?: string | null
          original_amount?: number | null
          parent_invoice_id?: string | null
          partner_relationship_id?: string | null
          processing_notes?: string | null
          received_date?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          subcontractor_account_id?: string | null
          subcontractor_relationship_id?: string | null
          total_amount?: number | null
          updated_at?: string | null
          updated_by?: string | null
          vendor_account_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_carrier_id_fkey"
            columns: ["carrier_id"]
            isOneToOne: false
            referencedRelation: "carriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_currency_id_fkey"
            columns: ["currency_id"]
            isOneToOne: false
            referencedRelation: "currencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_parent_invoice_id_fkey"
            columns: ["parent_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_parent_invoice_id_fkey"
            columns: ["parent_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_parent_invoice_id_fkey"
            columns: ["parent_invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_partner_relationship_id_fkey"
            columns: ["partner_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_partners_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_partner_relationship_id_fkey"
            columns: ["partner_relationship_id"]
            isOneToOne: false
            referencedRelation: "partner_relationships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoices_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_subcontractor_relationship_id_fkey"
            columns: ["subcontractor_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_subcontractors_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_subcontractor_relationship_id_fkey"
            columns: ["subcontractor_relationship_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["relationship_id"]
          },
          {
            foreignKeyName: "invoices_subcontractor_relationship_id_fkey"
            columns: ["subcontractor_relationship_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_relationships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoices_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      lane_pairs: {
        Row: {
          account_id: string
          created_at: string
          created_by: string | null
          delivery_city_id: string | null
          delivery_country_id: string | null
          delivery_port_id: string | null
          id: string
          last_modified: string
          origin_city_id: string | null
          origin_country_id: string | null
          origin_port_id: string | null
          updated_by: string | null
        }
        Insert: {
          account_id: string
          created_at?: string
          created_by?: string | null
          delivery_city_id?: string | null
          delivery_country_id?: string | null
          delivery_port_id?: string | null
          id?: string
          last_modified?: string
          origin_city_id?: string | null
          origin_country_id?: string | null
          origin_port_id?: string | null
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string
          created_by?: string | null
          delivery_city_id?: string | null
          delivery_country_id?: string | null
          delivery_port_id?: string | null
          id?: string
          last_modified?: string
          origin_city_id?: string | null
          origin_country_id?: string | null
          origin_port_id?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lane_pairs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lane_pairs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "lane_pairs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lane_pairs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lane_pairs_delivery_city_id_fkey"
            columns: ["delivery_city_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lane_pairs_delivery_country_id_fkey"
            columns: ["delivery_country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lane_pairs_delivery_port_id_fkey"
            columns: ["delivery_port_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lane_pairs_origin_city_id_fkey"
            columns: ["origin_city_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lane_pairs_origin_country_id_fkey"
            columns: ["origin_country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lane_pairs_origin_port_id_fkey"
            columns: ["origin_port_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      line_item_validations: {
        Row: {
          amount_difference: number | null
          created_at: string | null
          discrepancy_type: string | null
          expected_amount: number | null
          expected_rate: number | null
          id: string
          invoiced_amount: number | null
          invoiced_rate: number | null
          line_item_id: string
          match_confidence: number | null
          match_criteria: Json | null
          match_notes: string | null
          matched_charge_id: string | null
          matched_lane_pair_id: string | null
          matched_rate_card_id: string | null
          rate_difference: number | null
          rate_difference_percentage: number | null
          resolution_notes: string | null
          resolution_reason: string | null
          resolution_type: string | null
          resolved_amount: number | null
          resolved_at: string | null
          resolved_by: string | null
          resolved_rate: number | null
          updated_at: string | null
          validation_result_id: string
          validation_status: string | null
        }
        Insert: {
          amount_difference?: number | null
          created_at?: string | null
          discrepancy_type?: string | null
          expected_amount?: number | null
          expected_rate?: number | null
          id?: string
          invoiced_amount?: number | null
          invoiced_rate?: number | null
          line_item_id: string
          match_confidence?: number | null
          match_criteria?: Json | null
          match_notes?: string | null
          matched_charge_id?: string | null
          matched_lane_pair_id?: string | null
          matched_rate_card_id?: string | null
          rate_difference?: number | null
          rate_difference_percentage?: number | null
          resolution_notes?: string | null
          resolution_reason?: string | null
          resolution_type?: string | null
          resolved_amount?: number | null
          resolved_at?: string | null
          resolved_by?: string | null
          resolved_rate?: number | null
          updated_at?: string | null
          validation_result_id: string
          validation_status?: string | null
        }
        Update: {
          amount_difference?: number | null
          created_at?: string | null
          discrepancy_type?: string | null
          expected_amount?: number | null
          expected_rate?: number | null
          id?: string
          invoiced_amount?: number | null
          invoiced_rate?: number | null
          line_item_id?: string
          match_confidence?: number | null
          match_criteria?: Json | null
          match_notes?: string | null
          matched_charge_id?: string | null
          matched_lane_pair_id?: string | null
          matched_rate_card_id?: string | null
          rate_difference?: number | null
          rate_difference_percentage?: number | null
          resolution_notes?: string | null
          resolution_reason?: string | null
          resolution_type?: string | null
          resolved_amount?: number | null
          resolved_at?: string | null
          resolved_by?: string | null
          resolved_rate?: number | null
          updated_at?: string | null
          validation_result_id?: string
          validation_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "line_item_validations_line_item_id_fkey"
            columns: ["line_item_id"]
            isOneToOne: false
            referencedRelation: "invoice_line_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_charge_id_fkey"
            columns: ["matched_charge_id"]
            isOneToOne: false
            referencedRelation: "rate_card_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_charge_id_fkey"
            columns: ["matched_charge_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["charge_id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_lane_pair_id_fkey"
            columns: ["matched_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "active_spot_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_lane_pair_id_fkey"
            columns: ["matched_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "rate_card_lane_pairs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_lane_pair_id_fkey"
            columns: ["matched_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "rate_card_lane_pairs_with_access"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_lane_pair_id_fkey"
            columns: ["matched_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["lane_pair_id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_rate_card_id_fkey"
            columns: ["matched_rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_rate_card_id_fkey"
            columns: ["matched_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_rate_card_id_fkey"
            columns: ["matched_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_rate_card_id_fkey"
            columns: ["matched_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_rate_card_id_fkey"
            columns: ["matched_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_rate_card_id_fkey"
            columns: ["matched_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_rate_card_id_fkey"
            columns: ["matched_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_rate_card_id_fkey"
            columns: ["matched_rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_rate_card_id_fkey"
            columns: ["matched_rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_item_validations_matched_rate_card_id_fkey"
            columns: ["matched_rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_item_validations_validation_result_id_fkey"
            columns: ["validation_result_id"]
            isOneToOne: false
            referencedRelation: "invoice_validation_results"
            referencedColumns: ["id"]
          },
        ]
      }
      location_aliases: {
        Row: {
          alias_type: string
          alias_value: string
          created_at: string | null
          id: string
          is_primary: boolean | null
          location_id: string
        }
        Insert: {
          alias_type: string
          alias_value: string
          created_at?: string | null
          id?: string
          is_primary?: boolean | null
          location_id: string
        }
        Update: {
          alias_type?: string
          alias_value?: string
          created_at?: string | null
          id?: string
          is_primary?: boolean | null
          location_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_aliases_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "unlocode_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          city_name: string | null
          country_id: string
          created_at: string | null
          created_by: string | null
          description: string
          id: string
          is_active: boolean | null
          last_modified: string
          latitude: number | null
          location_code: string
          location_type: Database["public"]["Enums"]["location_type"] | null
          longitude: number | null
          state_province: string | null
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          city_name?: string | null
          country_id: string
          created_at?: string | null
          created_by?: string | null
          description: string
          id?: string
          is_active?: boolean | null
          last_modified?: string
          latitude?: number | null
          location_code: string
          location_type?: Database["public"]["Enums"]["location_type"] | null
          longitude?: number | null
          state_province?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          city_name?: string | null
          country_id?: string
          created_at?: string | null
          created_by?: string | null
          description?: string
          id?: string
          is_active?: boolean | null
          last_modified?: string
          latitude?: number | null
          location_code?: string
          location_type?: Database["public"]["Enums"]["location_type"] | null
          longitude?: number | null
          state_province?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "locations_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
        ]
      }
      locations_backup: {
        Row: {
          account_id: string | null
          country_id: string | null
          description: string | null
          id: string | null
          is_custom: boolean | null
          last_modified: string | null
          location_code: string | null
        }
        Insert: {
          account_id?: string | null
          country_id?: string | null
          description?: string | null
          id?: string | null
          is_custom?: boolean | null
          last_modified?: string | null
          location_code?: string | null
        }
        Update: {
          account_id?: string | null
          country_id?: string | null
          description?: string | null
          id?: string | null
          is_custom?: boolean | null
          last_modified?: string | null
          location_code?: string | null
        }
        Relationships: []
      }
      lsp_account_applications: {
        Row: {
          applicant_user_id: string | null
          certifications: string[] | null
          company_address: string | null
          company_email: string
          company_name: string
          company_phone: string | null
          company_website: string | null
          coverage_regions: string[] | null
          created_account_id: string | null
          created_at: string | null
          created_lsp_account_id: string | null
          id: string
          originating_shipper_account_id: string | null
          rejection_reason: string | null
          requested_pricing_tier_id: string | null
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          service_types: string[] | null
          status: string | null
          submitted_at: string | null
          tax_id: string | null
          updated_at: string | null
        }
        Insert: {
          applicant_user_id?: string | null
          certifications?: string[] | null
          company_address?: string | null
          company_email: string
          company_name: string
          company_phone?: string | null
          company_website?: string | null
          coverage_regions?: string[] | null
          created_account_id?: string | null
          created_at?: string | null
          created_lsp_account_id?: string | null
          id?: string
          originating_shipper_account_id?: string | null
          rejection_reason?: string | null
          requested_pricing_tier_id?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          service_types?: string[] | null
          status?: string | null
          submitted_at?: string | null
          tax_id?: string | null
          updated_at?: string | null
        }
        Update: {
          applicant_user_id?: string | null
          certifications?: string[] | null
          company_address?: string | null
          company_email?: string
          company_name?: string
          company_phone?: string | null
          company_website?: string | null
          coverage_regions?: string[] | null
          created_account_id?: string | null
          created_at?: string | null
          created_lsp_account_id?: string | null
          id?: string
          originating_shipper_account_id?: string | null
          rejection_reason?: string | null
          requested_pricing_tier_id?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          service_types?: string[] | null
          status?: string | null
          submitted_at?: string | null
          tax_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lsp_account_applications_created_account_id_fkey"
            columns: ["created_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_account_applications_created_account_id_fkey"
            columns: ["created_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "lsp_account_applications_created_account_id_fkey"
            columns: ["created_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_account_applications_created_account_id_fkey"
            columns: ["created_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_account_applications_created_lsp_account_id_fkey"
            columns: ["created_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_account_applications_created_lsp_account_id_fkey"
            columns: ["created_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "lsp_account_applications_created_lsp_account_id_fkey"
            columns: ["created_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_account_applications_created_lsp_account_id_fkey"
            columns: ["created_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_account_applications_originating_shipper_account_id_fkey"
            columns: ["originating_shipper_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_account_applications_originating_shipper_account_id_fkey"
            columns: ["originating_shipper_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "lsp_account_applications_originating_shipper_account_id_fkey"
            columns: ["originating_shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_account_applications_originating_shipper_account_id_fkey"
            columns: ["originating_shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_account_applications_requested_pricing_tier_id_fkey"
            columns: ["requested_pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tier_limits_view"
            referencedColumns: ["pricing_tier_id"]
          },
          {
            foreignKeyName: "lsp_account_applications_requested_pricing_tier_id_fkey"
            columns: ["requested_pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      lsp_profiles: {
        Row: {
          account_id: string
          address_line_1: string | null
          address_line_2: string | null
          banking_details: Json | null
          certifications: Json | null
          city: string | null
          company_description: string | null
          company_size: string | null
          country: string | null
          country_code: string | null
          created_at: string
          created_by: string | null
          date_established: string | null
          freight_modes: string[]
          id: string
          insurance_coverage: Json | null
          last_modified: string
          legal_name: string
          onboarding_completed_at: string | null
          onboarding_step: string | null
          payment_terms: string | null
          postal_code: string | null
          preferred_currency: string | null
          primary_contact_email: string | null
          primary_contact_name: string | null
          primary_contact_phone: string | null
          primary_ports: string[] | null
          primary_tax_id_type:
            | Database["public"]["Enums"]["tax_identifier_type"]
            | null
          profile_complete: boolean
          regions_covered: Json | null
          service_types: string[]
          special_capabilities: string[] | null
          state_province: string | null
          tax_id: string
          tax_identifiers: Json | null
          trading_name: string | null
          updated_by: string | null
          verification_notes: string | null
          verification_status: string | null
          verified_at: string | null
          verified_by: string | null
          website_url: string | null
        }
        Insert: {
          account_id: string
          address_line_1?: string | null
          address_line_2?: string | null
          banking_details?: Json | null
          certifications?: Json | null
          city?: string | null
          company_description?: string | null
          company_size?: string | null
          country?: string | null
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          date_established?: string | null
          freight_modes?: string[]
          id?: string
          insurance_coverage?: Json | null
          last_modified?: string
          legal_name: string
          onboarding_completed_at?: string | null
          onboarding_step?: string | null
          payment_terms?: string | null
          postal_code?: string | null
          preferred_currency?: string | null
          primary_contact_email?: string | null
          primary_contact_name?: string | null
          primary_contact_phone?: string | null
          primary_ports?: string[] | null
          primary_tax_id_type?:
            | Database["public"]["Enums"]["tax_identifier_type"]
            | null
          profile_complete?: boolean
          regions_covered?: Json | null
          service_types?: string[]
          special_capabilities?: string[] | null
          state_province?: string | null
          tax_id: string
          tax_identifiers?: Json | null
          trading_name?: string | null
          updated_by?: string | null
          verification_notes?: string | null
          verification_status?: string | null
          verified_at?: string | null
          verified_by?: string | null
          website_url?: string | null
        }
        Update: {
          account_id?: string
          address_line_1?: string | null
          address_line_2?: string | null
          banking_details?: Json | null
          certifications?: Json | null
          city?: string | null
          company_description?: string | null
          company_size?: string | null
          country?: string | null
          country_code?: string | null
          created_at?: string
          created_by?: string | null
          date_established?: string | null
          freight_modes?: string[]
          id?: string
          insurance_coverage?: Json | null
          last_modified?: string
          legal_name?: string
          onboarding_completed_at?: string | null
          onboarding_step?: string | null
          payment_terms?: string | null
          postal_code?: string | null
          preferred_currency?: string | null
          primary_contact_email?: string | null
          primary_contact_name?: string | null
          primary_contact_phone?: string | null
          primary_ports?: string[] | null
          primary_tax_id_type?:
            | Database["public"]["Enums"]["tax_identifier_type"]
            | null
          profile_complete?: boolean
          regions_covered?: Json | null
          service_types?: string[]
          special_capabilities?: string[] | null
          state_province?: string | null
          tax_id?: string
          tax_identifiers?: Json | null
          trading_name?: string | null
          updated_by?: string | null
          verification_notes?: string | null
          verification_status?: string | null
          verified_at?: string | null
          verified_by?: string | null
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lsp_profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "lsp_profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      lsp_vendors: {
        Row: {
          commission_rate: number | null
          contract_details: Json | null
          created_at: string | null
          created_by: string | null
          id: string
          is_active: boolean | null
          lsp_account_id: string
          relationship_type: string | null
          updated_at: string | null
          vendor_account_id: string
          vendor_code: string | null
        }
        Insert: {
          commission_rate?: number | null
          contract_details?: Json | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          lsp_account_id: string
          relationship_type?: string | null
          updated_at?: string | null
          vendor_account_id: string
          vendor_code?: string | null
        }
        Update: {
          commission_rate?: number | null
          contract_details?: Json | null
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          lsp_account_id?: string
          relationship_type?: string | null
          updated_at?: string | null
          vendor_account_id?: string
          vendor_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lsp_vendors_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_vendors_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "lsp_vendors_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_vendors_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_vendors_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_vendors_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "lsp_vendors_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_vendors_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      master_bills: {
        Row: {
          account_id: string
          ata: string | null
          atd: string | null
          booking_number: string | null
          carrier: string | null
          created_at: string
          created_by: string | null
          eta: string | null
          etd: string | null
          id: string
          last_modified: string
          mbl_number: string
          notes: string | null
          port_of_discharge: string | null
          port_of_loading: string | null
          route: string | null
          status: Database["public"]["Enums"]["mbl_status"]
          updated_by: string | null
          vessel: string | null
          voyage: string | null
        }
        Insert: {
          account_id: string
          ata?: string | null
          atd?: string | null
          booking_number?: string | null
          carrier?: string | null
          created_at?: string
          created_by?: string | null
          eta?: string | null
          etd?: string | null
          id?: string
          last_modified?: string
          mbl_number: string
          notes?: string | null
          port_of_discharge?: string | null
          port_of_loading?: string | null
          route?: string | null
          status?: Database["public"]["Enums"]["mbl_status"]
          updated_by?: string | null
          vessel?: string | null
          voyage?: string | null
        }
        Update: {
          account_id?: string
          ata?: string | null
          atd?: string | null
          booking_number?: string | null
          carrier?: string | null
          created_at?: string
          created_by?: string | null
          eta?: string | null
          etd?: string | null
          id?: string
          last_modified?: string
          mbl_number?: string
          notes?: string | null
          port_of_discharge?: string | null
          port_of_loading?: string | null
          route?: string | null
          status?: Database["public"]["Enums"]["mbl_status"]
          updated_by?: string | null
          vessel?: string | null
          voyage?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "master_bills_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "master_bills_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "master_bills_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "master_bills_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      metered_charges: {
        Row: {
          account_id: string
          billing_cycle_id: string
          charge_date: string
          created_at: string | null
          description: string | null
          id: string
          is_overage: boolean | null
          metric_type: Database["public"]["Enums"]["usage_metric_type"]
          quantity: number
          total_amount: number
          unit_price: number
        }
        Insert: {
          account_id: string
          billing_cycle_id: string
          charge_date: string
          created_at?: string | null
          description?: string | null
          id?: string
          is_overage?: boolean | null
          metric_type: Database["public"]["Enums"]["usage_metric_type"]
          quantity: number
          total_amount: number
          unit_price: number
        }
        Update: {
          account_id?: string
          billing_cycle_id?: string
          charge_date?: string
          created_at?: string | null
          description?: string | null
          id?: string
          is_overage?: boolean | null
          metric_type?: Database["public"]["Enums"]["usage_metric_type"]
          quantity?: number
          total_amount?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "metered_charges_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metered_charges_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "metered_charges_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metered_charges_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metered_charges_billing_cycle_id_fkey"
            columns: ["billing_cycle_id"]
            isOneToOne: false
            referencedRelation: "billing_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metered_charges_billing_cycle_id_fkey"
            columns: ["billing_cycle_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["billing_cycle_id"]
          },
        ]
      }
      metered_pricing_rules: {
        Row: {
          created_at: string | null
          from_quantity: number
          id: string
          price_per_unit: number
          pricing_tier_id: string | null
          resource_type: string
          to_quantity: number | null
        }
        Insert: {
          created_at?: string | null
          from_quantity: number
          id?: string
          price_per_unit: number
          pricing_tier_id?: string | null
          resource_type: string
          to_quantity?: number | null
        }
        Update: {
          created_at?: string | null
          from_quantity?: number
          id?: string
          price_per_unit?: number
          pricing_tier_id?: string | null
          resource_type?: string
          to_quantity?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "metered_pricing_rules_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tier_limits_view"
            referencedColumns: ["pricing_tier_id"]
          },
          {
            foreignKeyName: "metered_pricing_rules_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      migration_conflicts: {
        Row: {
          conflict_key: string
          conflict_value: string
          id: string
          migration_run_at: string | null
          notes: string | null
          prod_record: Json
          qa_record: Json
          resolution_status: string | null
          resolved_at: string | null
          resolved_by: string | null
          run_id: string | null
          table_name: string
        }
        Insert: {
          conflict_key: string
          conflict_value: string
          id?: string
          migration_run_at?: string | null
          notes?: string | null
          prod_record: Json
          qa_record: Json
          resolution_status?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          run_id?: string | null
          table_name: string
        }
        Update: {
          conflict_key?: string
          conflict_value?: string
          id?: string
          migration_run_at?: string | null
          notes?: string | null
          prod_record?: Json
          qa_record?: Json
          resolution_status?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          run_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      migration_log: {
        Row: {
          error_detail: string | null
          id: string
          level: string
          logged_at: string | null
          message: string
          rows_conflicted: number | null
          rows_inserted: number | null
          rows_skipped: number | null
          run_id: string
          step: string
        }
        Insert: {
          error_detail?: string | null
          id?: string
          level: string
          logged_at?: string | null
          message: string
          rows_conflicted?: number | null
          rows_inserted?: number | null
          rows_skipped?: number | null
          run_id: string
          step: string
        }
        Update: {
          error_detail?: string | null
          id?: string
          level?: string
          logged_at?: string | null
          message?: string
          rows_conflicted?: number | null
          rows_inserted?: number | null
          rows_skipped?: number | null
          run_id?: string
          step?: string
        }
        Relationships: []
      }
      nonces: {
        Row: {
          client_token: string
          created_at: string
          expires_at: string
          id: string
          last_verification_at: string | null
          last_verification_ip: unknown
          last_verification_user_agent: string | null
          metadata: Json | null
          nonce: string
          purpose: string
          revoked: boolean
          revoked_reason: string | null
          scopes: string[] | null
          used_at: string | null
          user_id: string | null
          verification_attempts: number
        }
        Insert: {
          client_token: string
          created_at?: string
          expires_at: string
          id?: string
          last_verification_at?: string | null
          last_verification_ip?: unknown
          last_verification_user_agent?: string | null
          metadata?: Json | null
          nonce: string
          purpose: string
          revoked?: boolean
          revoked_reason?: string | null
          scopes?: string[] | null
          used_at?: string | null
          user_id?: string | null
          verification_attempts?: number
        }
        Update: {
          client_token?: string
          created_at?: string
          expires_at?: string
          id?: string
          last_verification_at?: string | null
          last_verification_ip?: unknown
          last_verification_user_agent?: string | null
          metadata?: Json | null
          nonce?: string
          purpose?: string
          revoked?: boolean
          revoked_reason?: string | null
          scopes?: string[] | null
          used_at?: string | null
          user_id?: string | null
          verification_attempts?: number
        }
        Relationships: []
      }
      notifications: {
        Row: {
          account_id: string
          body: string
          channel: Database["public"]["Enums"]["notification_channel"]
          created_at: string
          dismissed: boolean
          expires_at: string | null
          id: number
          link: string | null
          related_entity: string | null
          related_entity_id: string | null
          status: string | null
          title: string | null
          type: Database["public"]["Enums"]["notification_type"]
          user_id: string | null
        }
        Insert: {
          account_id: string
          body: string
          channel?: Database["public"]["Enums"]["notification_channel"]
          created_at?: string
          dismissed?: boolean
          expires_at?: string | null
          id?: never
          link?: string | null
          related_entity?: string | null
          related_entity_id?: string | null
          status?: string | null
          title?: string | null
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string | null
        }
        Update: {
          account_id?: string
          body?: string
          channel?: Database["public"]["Enums"]["notification_channel"]
          created_at?: string
          dismissed?: boolean
          expires_at?: string | null
          id?: never
          link?: string | null
          related_entity?: string | null
          related_entity_id?: string | null
          status?: string | null
          title?: string | null
          type?: Database["public"]["Enums"]["notification_type"]
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "notifications_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string
          id: string
          order_id: string
          price_amount: number | null
          product_id: string
          quantity: number
          updated_at: string
          variant_id: string
        }
        Insert: {
          created_at?: string
          id: string
          order_id: string
          price_amount?: number | null
          product_id: string
          quantity?: number
          updated_at?: string
          variant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          order_id?: string
          price_amount?: number | null
          product_id?: string
          quantity?: number
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          account_id: string
          billing_customer_id: number
          billing_provider: Database["public"]["Enums"]["billing_provider"]
          created_at: string
          currency: string
          id: string
          status: Database["public"]["Enums"]["payment_status"]
          total_amount: number
          updated_at: string
        }
        Insert: {
          account_id: string
          billing_customer_id: number
          billing_provider: Database["public"]["Enums"]["billing_provider"]
          created_at?: string
          currency: string
          id: string
          status: Database["public"]["Enums"]["payment_status"]
          total_amount: number
          updated_at?: string
        }
        Update: {
          account_id?: string
          billing_customer_id?: number
          billing_provider?: Database["public"]["Enums"]["billing_provider"]
          created_at?: string
          currency?: string
          id?: string
          status?: Database["public"]["Enums"]["payment_status"]
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "orders_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_billing_customer_id_fkey"
            columns: ["billing_customer_id"]
            isOneToOne: false
            referencedRelation: "billing_customers"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          account_id: string
          city: string | null
          contact_first_name: string | null
          contact_last_name: string | null
          country: string | null
          created_at: string
          created_by: string | null
          email_address: string | null
          id: string
          last_modified: string
          org_name: string
          org_street_address_1: string | null
          org_street_address_2: string | null
          phone_number: string | null
          state: string | null
          updated_by: string | null
        }
        Insert: {
          account_id: string
          city?: string | null
          contact_first_name?: string | null
          contact_last_name?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          email_address?: string | null
          id?: string
          last_modified?: string
          org_name: string
          org_street_address_1?: string | null
          org_street_address_2?: string | null
          phone_number?: string | null
          state?: string | null
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          city?: string | null
          contact_first_name?: string | null
          contact_last_name?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          email_address?: string | null
          id?: string
          last_modified?: string
          org_name?: string
          org_street_address_1?: string | null
          org_street_address_2?: string | null
          phone_number?: string | null
          state?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organizations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organizations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "organizations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organizations_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_charge_code_markups: {
        Row: {
          charge_code_id: string
          created_at: string | null
          created_by: string | null
          effective_from: string | null
          effective_to: string | null
          id: string
          markup_percentage: number
          markup_type: string | null
          partner_relationship_id: string
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          charge_code_id: string
          created_at?: string | null
          created_by?: string | null
          effective_from?: string | null
          effective_to?: string | null
          id?: string
          markup_percentage: number
          markup_type?: string | null
          partner_relationship_id: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          charge_code_id?: string
          created_at?: string | null
          created_by?: string | null
          effective_from?: string | null
          effective_to?: string | null
          id?: string
          markup_percentage?: number
          markup_type?: string | null
          partner_relationship_id?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_charge_code_markups_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_charge_code_markups_partner_relationship_id_fkey"
            columns: ["partner_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_partners_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_charge_code_markups_partner_relationship_id_fkey"
            columns: ["partner_relationship_id"]
            isOneToOne: false
            referencedRelation: "partner_relationships"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string | null
          created_by: string | null
          declined_at: string | null
          expires_at: string
          id: string
          invitation_message: string | null
          invitation_token: string
          markup_percentage: number | null
          markup_type: string | null
          partner_code: string | null
          partner_email: string
          partner_name: string
          primary_lsp_account_id: string
          status: string | null
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string | null
          created_by?: string | null
          declined_at?: string | null
          expires_at?: string
          id?: string
          invitation_message?: string | null
          invitation_token?: string
          markup_percentage?: number | null
          markup_type?: string | null
          partner_code?: string | null
          partner_email: string
          partner_name: string
          primary_lsp_account_id: string
          status?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          accepted_at?: string | null
          created_at?: string | null
          created_by?: string | null
          declined_at?: string | null
          expires_at?: string
          id?: string
          invitation_message?: string | null
          invitation_token?: string
          markup_percentage?: number | null
          markup_type?: string | null
          partner_code?: string | null
          partner_email?: string
          partner_name?: string
          primary_lsp_account_id?: string
          status?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_invitations_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_invitations_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "partner_invitations_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_invitations_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_rate_notifications: {
        Row: {
          created_at: string | null
          id: string
          lsp_account_id: string
          message: string
          metadata: Json | null
          notification_type: string
          partner_user_id: string
          rate_card_id: string | null
          status: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          lsp_account_id: string
          message: string
          metadata?: Json | null
          notification_type: string
          partner_user_id: string
          rate_card_id?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          lsp_account_id?: string
          message?: string
          metadata?: Json | null
          notification_type?: string
          partner_user_id?: string
          rate_card_id?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_rate_notifications_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_rate_notifications_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "partner_rate_notifications_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_rate_notifications_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_rate_notifications_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "partner_rate_notifications_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_rate_notifications_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_rate_notifications_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_rate_notifications_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_rate_notifications_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_rate_notifications_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_rate_notifications_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "partner_rate_notifications_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_rate_notifications_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_relationships: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          markup_percentage: number
          markup_type: string | null
          on_time_delivery_rate: number | null
          partner_code: string
          partner_user_id: string
          payment_terms: string | null
          performance_score: number | null
          primary_contact_email: string | null
          primary_contact_name: string | null
          primary_contact_phone: string | null
          primary_lsp_account_id: string
          quality_rating: number | null
          relationship_data: Json | null
          status: string | null
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          markup_percentage?: number
          markup_type?: string | null
          on_time_delivery_rate?: number | null
          partner_code: string
          partner_user_id: string
          payment_terms?: string | null
          performance_score?: number | null
          primary_contact_email?: string | null
          primary_contact_name?: string | null
          primary_contact_phone?: string | null
          primary_lsp_account_id: string
          quality_rating?: number | null
          relationship_data?: Json | null
          status?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          markup_percentage?: number
          markup_type?: string | null
          on_time_delivery_rate?: number | null
          partner_code?: string
          partner_user_id?: string
          payment_terms?: string | null
          performance_score?: number | null
          primary_contact_email?: string | null
          primary_contact_name?: string | null
          primary_contact_phone?: string | null
          primary_lsp_account_id?: string
          quality_rating?: number | null
          relationship_data?: Json | null
          status?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "partner_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      po_audit_log: {
        Row: {
          account_id: string
          change_source: Database["public"]["Enums"]["po_change_source"]
          changed_by: string | null
          created_at: string
          field_name: string
          id: string
          new_value: string | null
          old_value: string | null
          purchase_order_id: string
        }
        Insert: {
          account_id: string
          change_source?: Database["public"]["Enums"]["po_change_source"]
          changed_by?: string | null
          created_at?: string
          field_name: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          purchase_order_id: string
        }
        Update: {
          account_id?: string
          change_source?: Database["public"]["Enums"]["po_change_source"]
          changed_by?: string | null
          created_at?: string
          field_name?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          purchase_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "po_audit_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_audit_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "po_audit_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_audit_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_audit_log_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      po_lsp_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          created_at: string
          created_by: string | null
          decline_reason: string | null
          id: string
          lane_pair_id: string | null
          last_modified: string
          lsp_account_id: string
          notes: string | null
          purchase_order_id: string
          rate_card_id: string | null
          responded_at: string | null
          responded_by: string | null
          shipment_id: string | null
          shipper_account_id: string
          status: Database["public"]["Enums"]["po_lsp_assignment_status"]
          updated_by: string | null
          vendor_relationship_id: string | null
        }
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          created_at?: string
          created_by?: string | null
          decline_reason?: string | null
          id?: string
          lane_pair_id?: string | null
          last_modified?: string
          lsp_account_id: string
          notes?: string | null
          purchase_order_id: string
          rate_card_id?: string | null
          responded_at?: string | null
          responded_by?: string | null
          shipment_id?: string | null
          shipper_account_id: string
          status?: Database["public"]["Enums"]["po_lsp_assignment_status"]
          updated_by?: string | null
          vendor_relationship_id?: string | null
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          created_at?: string
          created_by?: string | null
          decline_reason?: string | null
          id?: string
          lane_pair_id?: string | null
          last_modified?: string
          lsp_account_id?: string
          notes?: string | null
          purchase_order_id?: string
          rate_card_id?: string | null
          responded_at?: string | null
          responded_by?: string | null
          shipment_id?: string | null
          shipper_account_id?: string
          status?: Database["public"]["Enums"]["po_lsp_assignment_status"]
          updated_by?: string | null
          vendor_relationship_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "po_lsp_assignments_lane_pair_id_fkey"
            columns: ["lane_pair_id"]
            isOneToOne: false
            referencedRelation: "active_spot_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_lane_pair_id_fkey"
            columns: ["lane_pair_id"]
            isOneToOne: false
            referencedRelation: "rate_card_lane_pairs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_lane_pair_id_fkey"
            columns: ["lane_pair_id"]
            isOneToOne: false
            referencedRelation: "rate_card_lane_pairs_with_access"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_lane_pair_id_fkey"
            columns: ["lane_pair_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["lane_pair_id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_vendor_relationships"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "po_lsp_assignments_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "vendor_relationships"
            referencedColumns: ["id"]
          },
        ]
      }
      po_shipment_links: {
        Row: {
          account_id: string
          created_at: string
          created_by: string | null
          id: string
          purchase_order_id: string
          shipment_id: string
        }
        Insert: {
          account_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          purchase_order_id: string
          shipment_id: string
        }
        Update: {
          account_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          purchase_order_id?: string
          shipment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "po_shipment_links_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_shipment_links_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "po_shipment_links_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_shipment_links_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_shipment_links_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_shipment_links_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      po_upload_history: {
        Row: {
          account_id: string
          id: string
          new_line_item_count: number
          purchase_order_id: string
          raw_file_name: string | null
          revision_number: number
          summary: string
          uploaded_at: string
          uploaded_by: string | null
        }
        Insert: {
          account_id: string
          id?: string
          new_line_item_count?: number
          purchase_order_id: string
          raw_file_name?: string | null
          revision_number: number
          summary: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Update: {
          account_id?: string
          id?: string
          new_line_item_count?: number
          purchase_order_id?: string
          raw_file_name?: string | null
          revision_number?: number
          summary?: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "po_upload_history_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_upload_history_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "po_upload_history_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_upload_history_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_upload_history_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_limit_definitions: {
        Row: {
          account_types: string[]
          created_at: string | null
          description: string | null
          display_name: string
          icon_name: string | null
          id: string
          is_active: boolean | null
          limit_key: string
          sort_order: number | null
          unit_name: string
          updated_at: string | null
        }
        Insert: {
          account_types?: string[]
          created_at?: string | null
          description?: string | null
          display_name: string
          icon_name?: string | null
          id?: string
          is_active?: boolean | null
          limit_key: string
          sort_order?: number | null
          unit_name: string
          updated_at?: string | null
        }
        Update: {
          account_types?: string[]
          created_at?: string | null
          description?: string | null
          display_name?: string
          icon_name?: string | null
          id?: string
          is_active?: boolean | null
          limit_key?: string
          sort_order?: number | null
          unit_name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      pricing_tier_dynamic_limits: {
        Row: {
          created_at: string | null
          id: string
          limit_key: string
          limit_value: number
          pricing_tier_id: string
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          limit_key: string
          limit_value?: number
          pricing_tier_id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          limit_key?: string
          limit_value?: number
          pricing_tier_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pricing_tier_dynamic_limits_limit_key_fkey"
            columns: ["limit_key"]
            isOneToOne: false
            referencedRelation: "pricing_limit_definitions"
            referencedColumns: ["limit_key"]
          },
          {
            foreignKeyName: "pricing_tier_dynamic_limits_limit_key_fkey"
            columns: ["limit_key"]
            isOneToOne: false
            referencedRelation: "pricing_tier_limits_view"
            referencedColumns: ["limit_key"]
          },
          {
            foreignKeyName: "pricing_tier_dynamic_limits_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tier_limits_view"
            referencedColumns: ["pricing_tier_id"]
          },
          {
            foreignKeyName: "pricing_tier_dynamic_limits_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_tiers: {
        Row: {
          account_type: string
          annual_price: number | null
          created_at: string | null
          description: string | null
          display_name: string
          features: Json
          id: string
          included_customer_accounts: number | null
          included_lane_pairs: number | null
          included_lsp_connections: number | null
          included_monthly_invoices: number
          included_users: number
          is_active: boolean | null
          is_popular: boolean | null
          monthly_price: number
          overage_rates: Json | null
          sort_order: number | null
          tier_name: string
          updated_at: string | null
        }
        Insert: {
          account_type: string
          annual_price?: number | null
          created_at?: string | null
          description?: string | null
          display_name: string
          features?: Json
          id?: string
          included_customer_accounts?: number | null
          included_lane_pairs?: number | null
          included_lsp_connections?: number | null
          included_monthly_invoices: number
          included_users: number
          is_active?: boolean | null
          is_popular?: boolean | null
          monthly_price: number
          overage_rates?: Json | null
          sort_order?: number | null
          tier_name: string
          updated_at?: string | null
        }
        Update: {
          account_type?: string
          annual_price?: number | null
          created_at?: string | null
          description?: string | null
          display_name?: string
          features?: Json
          id?: string
          included_customer_accounts?: number | null
          included_lane_pairs?: number | null
          included_lsp_connections?: number | null
          included_monthly_invoices?: number
          included_users?: number
          is_active?: boolean | null
          is_popular?: boolean | null
          monthly_price?: number
          overage_rates?: Json | null
          sort_order?: number | null
          tier_name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      purchase_order_line_items: {
        Row: {
          account_id: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          last_modified: string
          lovisa_item_no: string | null
          pick_warehouse: string | null
          price_per_unit: number | null
          purchase_order_id: string
          qty: number | null
          section: string | null
          sort_order: number | null
          supplier: string | null
          supplier_item_no: string | null
          total_price: number | null
          updated_by: string | null
        }
        Insert: {
          account_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          last_modified?: string
          lovisa_item_no?: string | null
          pick_warehouse?: string | null
          price_per_unit?: number | null
          purchase_order_id: string
          qty?: number | null
          section?: string | null
          sort_order?: number | null
          supplier?: string | null
          supplier_item_no?: string | null
          total_price?: number | null
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          last_modified?: string
          lovisa_item_no?: string | null
          pick_warehouse?: string | null
          price_per_unit?: number | null
          purchase_order_id?: string
          qty?: number | null
          section?: string | null
          sort_order?: number | null
          supplier?: string | null
          supplier_item_no?: string | null
          total_price?: number | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_line_items_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_line_items_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "purchase_order_line_items_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_line_items_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_line_items_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          account_id: string
          country: string | null
          created_at: string
          created_by: string | null
          currency: string | null
          id: string
          last_modified: string
          order_date: string | null
          po_number: string
          po_type: Database["public"]["Enums"]["po_type"]
          raw_file_name: string | null
          raw_file_url: string | null
          required_delivery_date: string | null
          revision: string | null
          revision_number: number
          status: Database["public"]["Enums"]["po_status"]
          store_name: string | null
          store_number: string | null
          supplier: string | null
          updated_by: string | null
        }
        Insert: {
          account_id: string
          country?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          id?: string
          last_modified?: string
          order_date?: string | null
          po_number: string
          po_type?: Database["public"]["Enums"]["po_type"]
          raw_file_name?: string | null
          raw_file_url?: string | null
          required_delivery_date?: string | null
          revision?: string | null
          revision_number?: number
          status?: Database["public"]["Enums"]["po_status"]
          store_name?: string | null
          store_number?: string | null
          supplier?: string | null
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          country?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          id?: string
          last_modified?: string
          order_date?: string | null
          po_number?: string
          po_type?: Database["public"]["Enums"]["po_type"]
          raw_file_name?: string | null
          raw_file_url?: string | null
          required_delivery_date?: string | null
          revision?: string | null
          revision_number?: number
          status?: Database["public"]["Enums"]["po_status"]
          store_name?: string | null
          store_number?: string | null
          supplier?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "purchase_orders_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_card_approvals: {
        Row: {
          account_id: string
          approval_context: Json | null
          approval_role: string | null
          approval_sequence: number
          approval_status: string
          approval_token: string | null
          approval_type: string
          approved_at: string | null
          approver_email: string
          approver_name: string | null
          approver_user_id: string | null
          comments: string | null
          created_at: string
          created_by: string | null
          email_sent: boolean | null
          id: string
          is_final_approver: boolean | null
          rate_card_id: string
          rejected_at: string | null
          rejection_reason: string | null
          token_expires_at: string | null
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          account_id: string
          approval_context?: Json | null
          approval_role?: string | null
          approval_sequence?: number
          approval_status?: string
          approval_token?: string | null
          approval_type?: string
          approved_at?: string | null
          approver_email: string
          approver_name?: string | null
          approver_user_id?: string | null
          comments?: string | null
          created_at?: string
          created_by?: string | null
          email_sent?: boolean | null
          id?: string
          is_final_approver?: boolean | null
          rate_card_id: string
          rejected_at?: string | null
          rejection_reason?: string | null
          token_expires_at?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          approval_context?: Json | null
          approval_role?: string | null
          approval_sequence?: number
          approval_status?: string
          approval_token?: string | null
          approval_type?: string
          approved_at?: string | null
          approver_email?: string
          approver_name?: string | null
          approver_user_id?: string | null
          comments?: string | null
          created_at?: string
          created_by?: string | null
          email_sent?: boolean | null
          id?: string
          is_final_approver?: boolean | null
          rate_card_id?: string
          rejected_at?: string | null
          rejection_reason?: string | null
          token_expires_at?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_card_approvals_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_card_approvals_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_card_approvers: {
        Row: {
          account_id: string
          created_at: string | null
          created_by: string | null
          id: string
          is_active: boolean | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          account_id: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          account_id?: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rate_card_approvers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_card_approvers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_card_charges: {
        Row: {
          account_id: string
          apply_per_container: boolean | null
          base_charge_code_ids: string[] | null
          base_currency_amount: number | null
          charge_amount: number
          charge_code: string | null
          charge_code_id: string | null
          charge_currency: string
          charge_description: string | null
          charge_segment: string
          charge_template_id: string | null
          created_at: string | null
          created_by: string | null
          destination_currency: string | null
          exchange_rate_to_base: number | null
          id: string
          is_active: boolean | null
          is_mandatory: boolean | null
          is_overridden: boolean
          is_template_linked: boolean | null
          lane_pair_id: string
          maximum_charge: number | null
          minimum_charge: number | null
          origin_currency: string | null
          original_template_id: string | null
          overridden_at: string | null
          overridden_fields: string[] | null
          ptp_currency: string | null
          sort_order: number | null
          template_snapshot: Json | null
          template_version_id: string | null
          unit_of_measurement_id: string | null
          uom: string | null
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          account_id: string
          apply_per_container?: boolean | null
          base_charge_code_ids?: string[] | null
          base_currency_amount?: number | null
          charge_amount: number
          charge_code?: string | null
          charge_code_id?: string | null
          charge_currency?: string
          charge_description?: string | null
          charge_segment: string
          charge_template_id?: string | null
          created_at?: string | null
          created_by?: string | null
          destination_currency?: string | null
          exchange_rate_to_base?: number | null
          id?: string
          is_active?: boolean | null
          is_mandatory?: boolean | null
          is_overridden?: boolean
          is_template_linked?: boolean | null
          lane_pair_id: string
          maximum_charge?: number | null
          minimum_charge?: number | null
          origin_currency?: string | null
          original_template_id?: string | null
          overridden_at?: string | null
          overridden_fields?: string[] | null
          ptp_currency?: string | null
          sort_order?: number | null
          template_snapshot?: Json | null
          template_version_id?: string | null
          unit_of_measurement_id?: string | null
          uom?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          apply_per_container?: boolean | null
          base_charge_code_ids?: string[] | null
          base_currency_amount?: number | null
          charge_amount?: number
          charge_code?: string | null
          charge_code_id?: string | null
          charge_currency?: string
          charge_description?: string | null
          charge_segment?: string
          charge_template_id?: string | null
          created_at?: string | null
          created_by?: string | null
          destination_currency?: string | null
          exchange_rate_to_base?: number | null
          id?: string
          is_active?: boolean | null
          is_mandatory?: boolean | null
          is_overridden?: boolean
          is_template_linked?: boolean | null
          lane_pair_id?: string
          maximum_charge?: number | null
          minimum_charge?: number | null
          origin_currency?: string | null
          original_template_id?: string | null
          overridden_at?: string | null
          overridden_fields?: string[] | null
          ptp_currency?: string | null
          sort_order?: number | null
          template_snapshot?: Json | null
          template_version_id?: string | null
          unit_of_measurement_id?: string | null
          uom?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_card_charges_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_charges_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_card_charges_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_charges_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_charges_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_charges_charge_template_id_fkey"
            columns: ["charge_template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_charges_charge_template_id_fkey"
            columns: ["charge_template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_charges_lane_pair_id_fkey"
            columns: ["lane_pair_id"]
            isOneToOne: false
            referencedRelation: "active_spot_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_charges_lane_pair_id_fkey"
            columns: ["lane_pair_id"]
            isOneToOne: false
            referencedRelation: "rate_card_lane_pairs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_charges_lane_pair_id_fkey"
            columns: ["lane_pair_id"]
            isOneToOne: false
            referencedRelation: "rate_card_lane_pairs_with_access"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_charges_lane_pair_id_fkey"
            columns: ["lane_pair_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["lane_pair_id"]
          },
          {
            foreignKeyName: "rate_card_charges_original_template_id_fkey"
            columns: ["original_template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_charges_original_template_id_fkey"
            columns: ["original_template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_charges_template_version_id_fkey"
            columns: ["template_version_id"]
            isOneToOne: false
            referencedRelation: "charge_template_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_charges_uom_fk"
            columns: ["uom"]
            isOneToOne: false
            referencedRelation: "units_of_measurement"
            referencedColumns: ["uom_code"]
          },
        ]
      }
      rate_card_comments: {
        Row: {
          account_id: string
          comment_text: string
          comment_type: string | null
          created_at: string
          deleted_at: string | null
          id: string
          is_internal: boolean | null
          parent_comment_id: string | null
          rate_card_id: string
          updated_at: string | null
          user_email: string | null
          user_id: string | null
          user_name: string | null
        }
        Insert: {
          account_id: string
          comment_text: string
          comment_type?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_internal?: boolean | null
          parent_comment_id?: string | null
          rate_card_id: string
          updated_at?: string | null
          user_email?: string | null
          user_id?: string | null
          user_name?: string | null
        }
        Update: {
          account_id?: string
          comment_text?: string
          comment_type?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_internal?: boolean | null
          parent_comment_id?: string | null
          rate_card_id?: string
          updated_at?: string | null
          user_email?: string | null
          user_id?: string | null
          user_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_card_comments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_comments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_card_comments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_comments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_comments_parent_comment_id_fkey"
            columns: ["parent_comment_id"]
            isOneToOne: false
            referencedRelation: "rate_card_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_comments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_comments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_comments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_comments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_comments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_comments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_comments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_comments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_comments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_comments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_card_customer_assignments: {
        Row: {
          assigned_at: string | null
          assigned_by: string | null
          customer_account_id: string
          id: string
          is_active: boolean | null
          rate_card_id: string
        }
        Insert: {
          assigned_at?: string | null
          assigned_by?: string | null
          customer_account_id: string
          id?: string
          is_active?: boolean | null
          rate_card_id: string
        }
        Update: {
          assigned_at?: string | null
          assigned_by?: string | null
          customer_account_id?: string
          id?: string
          is_active?: boolean | null
          rate_card_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rate_card_customer_assignments_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_customer_assignments_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_card_customer_assignments_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_customer_assignments_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_customer_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_customer_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_customer_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_customer_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_customer_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_customer_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_customer_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_customer_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_customer_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_customer_assignments_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_card_lane_pairs: {
        Row: {
          account_id: string
          agreement_type: string | null
          carrier_id: string | null
          container_size_id: string | null
          container_type_id: string | null
          created_at: string | null
          created_by: string | null
          customer_account_id: string | null
          cutoff_time: string | null
          delivery_location_code: string | null
          demurrage_destination_days: number | null
          demurrage_origin_days: number | null
          detention_destination_days: number | null
          detention_origin_days: number | null
          direct_or_transhipment: string | null
          effective_from: string
          effective_to: string | null
          forwarder_name: string | null
          frequency: string | null
          id: string
          incoterms_id: string | null
          is_active: boolean | null
          lane_type: string | null
          lane_valid_from: string
          lane_valid_to: string
          notes: string | null
          origin_location_code: string | null
          original_lane_pair_id: string | null
          port_of_discharge_code: string
          port_of_loading_code: string
          rate_card_id: string
          service_scope: Database["public"]["Enums"]["service_scope"]
          service_type_id: string | null
          spot_notes: string | null
          spot_reference: string | null
          supplier_code: string | null
          transit_time_days: number | null
          transport_mode_id: string | null
          updated_at: string | null
          updated_by: string | null
          yearly_volume: string | null
        }
        Insert: {
          account_id: string
          agreement_type?: string | null
          carrier_id?: string | null
          container_size_id?: string | null
          container_type_id?: string | null
          created_at?: string | null
          created_by?: string | null
          customer_account_id?: string | null
          cutoff_time?: string | null
          delivery_location_code?: string | null
          demurrage_destination_days?: number | null
          demurrage_origin_days?: number | null
          detention_destination_days?: number | null
          detention_origin_days?: number | null
          direct_or_transhipment?: string | null
          effective_from?: string
          effective_to?: string | null
          forwarder_name?: string | null
          frequency?: string | null
          id?: string
          incoterms_id?: string | null
          is_active?: boolean | null
          lane_type?: string | null
          lane_valid_from: string
          lane_valid_to: string
          notes?: string | null
          origin_location_code?: string | null
          original_lane_pair_id?: string | null
          port_of_discharge_code: string
          port_of_loading_code: string
          rate_card_id: string
          service_scope: Database["public"]["Enums"]["service_scope"]
          service_type_id?: string | null
          spot_notes?: string | null
          spot_reference?: string | null
          supplier_code?: string | null
          transit_time_days?: number | null
          transport_mode_id?: string | null
          updated_at?: string | null
          updated_by?: string | null
          yearly_volume?: string | null
        }
        Update: {
          account_id?: string
          agreement_type?: string | null
          carrier_id?: string | null
          container_size_id?: string | null
          container_type_id?: string | null
          created_at?: string | null
          created_by?: string | null
          customer_account_id?: string | null
          cutoff_time?: string | null
          delivery_location_code?: string | null
          demurrage_destination_days?: number | null
          demurrage_origin_days?: number | null
          detention_destination_days?: number | null
          detention_origin_days?: number | null
          direct_or_transhipment?: string | null
          effective_from?: string
          effective_to?: string | null
          forwarder_name?: string | null
          frequency?: string | null
          id?: string
          incoterms_id?: string | null
          is_active?: boolean | null
          lane_type?: string | null
          lane_valid_from?: string
          lane_valid_to?: string
          notes?: string | null
          origin_location_code?: string | null
          original_lane_pair_id?: string | null
          port_of_discharge_code?: string
          port_of_loading_code?: string
          rate_card_id?: string
          service_scope?: Database["public"]["Enums"]["service_scope"]
          service_type_id?: string | null
          spot_notes?: string | null
          spot_reference?: string | null
          supplier_code?: string | null
          transit_time_days?: number | null
          transport_mode_id?: string | null
          updated_at?: string | null
          updated_by?: string | null
          yearly_volume?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_card_lane_pairs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_carrier_id_fkey"
            columns: ["carrier_id"]
            isOneToOne: false
            referencedRelation: "carriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_container_size_id_fkey"
            columns: ["container_size_id"]
            isOneToOne: false
            referencedRelation: "container_sizes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_container_type_id_fkey"
            columns: ["container_type_id"]
            isOneToOne: false
            referencedRelation: "container_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_incoterms_id_fkey"
            columns: ["incoterms_id"]
            isOneToOne: false
            referencedRelation: "inco_terms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_original_lane_pair_id_fkey"
            columns: ["original_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "active_spot_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_original_lane_pair_id_fkey"
            columns: ["original_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "rate_card_lane_pairs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_original_lane_pair_id_fkey"
            columns: ["original_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "rate_card_lane_pairs_with_access"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_original_lane_pair_id_fkey"
            columns: ["original_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["lane_pair_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_service_type_id_fkey"
            columns: ["service_type_id"]
            isOneToOne: false
            referencedRelation: "service_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_transport_mode_id_fkey"
            columns: ["transport_mode_id"]
            isOneToOne: false
            referencedRelation: "transport_modes"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_card_rates: {
        Row: {
          base_rate: number
          charge_code_id: string | null
          charge_segment: string | null
          container_size_id: string | null
          container_type_id: string | null
          created_at: string | null
          created_by: string | null
          currency_id: string | null
          effective_from: string | null
          effective_to: string | null
          id: string
          is_active: boolean | null
          is_conditional: boolean | null
          lane_pair_id: string | null
          maximum_charge: number | null
          minimum_charge: number | null
          rate_card_id: string
          unit_of_measurement_id: string | null
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          base_rate: number
          charge_code_id?: string | null
          charge_segment?: string | null
          container_size_id?: string | null
          container_type_id?: string | null
          created_at?: string | null
          created_by?: string | null
          currency_id?: string | null
          effective_from?: string | null
          effective_to?: string | null
          id?: string
          is_active?: boolean | null
          is_conditional?: boolean | null
          lane_pair_id?: string | null
          maximum_charge?: number | null
          minimum_charge?: number | null
          rate_card_id: string
          unit_of_measurement_id?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          base_rate?: number
          charge_code_id?: string | null
          charge_segment?: string | null
          container_size_id?: string | null
          container_type_id?: string | null
          created_at?: string | null
          created_by?: string | null
          currency_id?: string | null
          effective_from?: string | null
          effective_to?: string | null
          id?: string
          is_active?: boolean | null
          is_conditional?: boolean | null
          lane_pair_id?: string | null
          maximum_charge?: number | null
          minimum_charge?: number | null
          rate_card_id?: string
          unit_of_measurement_id?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_card_rates_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_rates_container_type_id_fkey"
            columns: ["container_type_id"]
            isOneToOne: false
            referencedRelation: "container_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_rates_currency_id_fkey"
            columns: ["currency_id"]
            isOneToOne: false
            referencedRelation: "currencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_rates_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_rates_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_rates_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_rates_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_rates_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_rates_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_rates_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_rates_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_rates_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_rates_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_card_summaries: {
        Row: {
          account_id: string
          base_currency: string
          created_at: string | null
          destination_charges_total: number | null
          grand_total_amount: number
          id: string
          lane_pair_id: string
          last_calculated: string | null
          management_charges_total: number | null
          origin_charges_total: number | null
          ptp_charges_total: number | null
          total_charges_count: number | null
          updated_at: string | null
        }
        Insert: {
          account_id: string
          base_currency?: string
          created_at?: string | null
          destination_charges_total?: number | null
          grand_total_amount: number
          id?: string
          lane_pair_id: string
          last_calculated?: string | null
          management_charges_total?: number | null
          origin_charges_total?: number | null
          ptp_charges_total?: number | null
          total_charges_count?: number | null
          updated_at?: string | null
        }
        Update: {
          account_id?: string
          base_currency?: string
          created_at?: string | null
          destination_charges_total?: number | null
          grand_total_amount?: number
          id?: string
          lane_pair_id?: string
          last_calculated?: string | null
          management_charges_total?: number | null
          origin_charges_total?: number | null
          ptp_charges_total?: number | null
          total_charges_count?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_card_summaries_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_summaries_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_card_summaries_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_summaries_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_summaries_lane_pair_id_fkey"
            columns: ["lane_pair_id"]
            isOneToOne: true
            referencedRelation: "active_spot_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_summaries_lane_pair_id_fkey"
            columns: ["lane_pair_id"]
            isOneToOne: true
            referencedRelation: "rate_card_lane_pairs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_summaries_lane_pair_id_fkey"
            columns: ["lane_pair_id"]
            isOneToOne: true
            referencedRelation: "rate_card_lane_pairs_with_access"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_summaries_lane_pair_id_fkey"
            columns: ["lane_pair_id"]
            isOneToOne: true
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["lane_pair_id"]
          },
        ]
      }
      rate_card_weight_brackets: {
        Row: {
          account_id: string
          bracket_name: string | null
          charge_id: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean | null
          minimum_charge: number | null
          rate_per_unit: number
          updated_at: string | null
          updated_by: string | null
          weight_from: number
          weight_to: number | null
        }
        Insert: {
          account_id: string
          bracket_name?: string | null
          charge_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          minimum_charge?: number | null
          rate_per_unit: number
          updated_at?: string | null
          updated_by?: string | null
          weight_from: number
          weight_to?: number | null
        }
        Update: {
          account_id?: string
          bracket_name?: string | null
          charge_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          minimum_charge?: number | null
          rate_per_unit?: number
          updated_at?: string | null
          updated_by?: string | null
          weight_from?: number
          weight_to?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_card_weight_brackets_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_weight_brackets_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_card_weight_brackets_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_weight_brackets_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_weight_brackets_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "rate_card_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_weight_brackets_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["charge_id"]
          },
        ]
      }
      rate_cards: {
        Row: {
          account_id: string
          agreement_type: Database["public"]["Enums"]["agreement_type"] | null
          applied_markup_percentage: number | null
          applied_markup_type: string | null
          approval_metadata: Json | null
          approval_notes: string | null
          approval_status: string | null
          approval_type: string | null
          approved_at: string | null
          base_currency: string
          carrier_id: string | null
          charge_code_id: string | null
          comments: string | null
          created_at: string
          created_by: string | null
          created_from_template_update: boolean | null
          demurrage_destination_days: number | null
          demurrage_origin_days: number | null
          detention_destination_days: number | null
          detention_origin_days: number | null
          effective_from: string | null
          effective_to: string | null
          expired_notified_at: string | null
          expiry_warning_sent_at: string | null
          forwarder_name: string | null
          has_local_modifications: boolean | null
          id: string
          is_active: boolean | null
          is_latest_version: boolean | null
          is_subcontractor_rate: boolean | null
          last_modified: string
          parent_rate_card_id: string | null
          partner_relationship_id: string | null
          rate_card_id: string
          rate_card_name: string | null
          rejected_at: string | null
          rejection_reason: string | null
          source_rate_card_id: string | null
          source_subcontractor_id: string | null
          submitted_at: string | null
          supplier_code: string | null
          transit_time_days: number | null
          transport_mode_id: string | null
          updated_by: string | null
          vendor_account_id: string | null
          vendor_data: Json | null
          vendor_name: string | null
          vendor_relationship_id: string | null
          version_notes: string | null
          version_number: number | null
          version_reason: string | null
          versioned_at: string | null
        }
        Insert: {
          account_id: string
          agreement_type?: Database["public"]["Enums"]["agreement_type"] | null
          applied_markup_percentage?: number | null
          applied_markup_type?: string | null
          approval_metadata?: Json | null
          approval_notes?: string | null
          approval_status?: string | null
          approval_type?: string | null
          approved_at?: string | null
          base_currency?: string
          carrier_id?: string | null
          charge_code_id?: string | null
          comments?: string | null
          created_at?: string
          created_by?: string | null
          created_from_template_update?: boolean | null
          demurrage_destination_days?: number | null
          demurrage_origin_days?: number | null
          detention_destination_days?: number | null
          detention_origin_days?: number | null
          effective_from?: string | null
          effective_to?: string | null
          expired_notified_at?: string | null
          expiry_warning_sent_at?: string | null
          forwarder_name?: string | null
          has_local_modifications?: boolean | null
          id?: string
          is_active?: boolean | null
          is_latest_version?: boolean | null
          is_subcontractor_rate?: boolean | null
          last_modified?: string
          parent_rate_card_id?: string | null
          partner_relationship_id?: string | null
          rate_card_id: string
          rate_card_name?: string | null
          rejected_at?: string | null
          rejection_reason?: string | null
          source_rate_card_id?: string | null
          source_subcontractor_id?: string | null
          submitted_at?: string | null
          supplier_code?: string | null
          transit_time_days?: number | null
          transport_mode_id?: string | null
          updated_by?: string | null
          vendor_account_id?: string | null
          vendor_data?: Json | null
          vendor_name?: string | null
          vendor_relationship_id?: string | null
          version_notes?: string | null
          version_number?: number | null
          version_reason?: string | null
          versioned_at?: string | null
        }
        Update: {
          account_id?: string
          agreement_type?: Database["public"]["Enums"]["agreement_type"] | null
          applied_markup_percentage?: number | null
          applied_markup_type?: string | null
          approval_metadata?: Json | null
          approval_notes?: string | null
          approval_status?: string | null
          approval_type?: string | null
          approved_at?: string | null
          base_currency?: string
          carrier_id?: string | null
          charge_code_id?: string | null
          comments?: string | null
          created_at?: string
          created_by?: string | null
          created_from_template_update?: boolean | null
          demurrage_destination_days?: number | null
          demurrage_origin_days?: number | null
          detention_destination_days?: number | null
          detention_origin_days?: number | null
          effective_from?: string | null
          effective_to?: string | null
          expired_notified_at?: string | null
          expiry_warning_sent_at?: string | null
          forwarder_name?: string | null
          has_local_modifications?: boolean | null
          id?: string
          is_active?: boolean | null
          is_latest_version?: boolean | null
          is_subcontractor_rate?: boolean | null
          last_modified?: string
          parent_rate_card_id?: string | null
          partner_relationship_id?: string | null
          rate_card_id?: string
          rate_card_name?: string | null
          rejected_at?: string | null
          rejection_reason?: string | null
          source_rate_card_id?: string | null
          source_subcontractor_id?: string | null
          submitted_at?: string | null
          supplier_code?: string | null
          transit_time_days?: number | null
          transport_mode_id?: string | null
          updated_by?: string | null
          vendor_account_id?: string | null
          vendor_data?: Json | null
          vendor_name?: string | null
          vendor_relationship_id?: string | null
          version_notes?: string | null
          version_number?: number | null
          version_reason?: string | null
          versioned_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_carrier_id_fkey"
            columns: ["carrier_id"]
            isOneToOne: false
            referencedRelation: "carriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_partner_relationship_id_fkey"
            columns: ["partner_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_partners_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_partner_relationship_id_fkey"
            columns: ["partner_relationship_id"]
            isOneToOne: false
            referencedRelation: "partner_relationships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_subcontractor_id_fkey"
            columns: ["source_subcontractor_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_subcontractor_id_fkey"
            columns: ["source_subcontractor_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_source_subcontractor_id_fkey"
            columns: ["source_subcontractor_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_subcontractor_id_fkey"
            columns: ["source_subcontractor_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_transport_mode_id_fkey"
            columns: ["transport_mode_id"]
            isOneToOne: false
            referencedRelation: "transport_modes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_vendor_relationships"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "vendor_relationships"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_matching_rules: {
        Row: {
          account_id: string
          created_at: string | null
          created_by: string | null
          id: string
          is_active: boolean | null
          match_config: Json
          priority: number | null
          rule_name: string
          rule_type: string
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          account_id: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          match_config: Json
          priority?: number | null
          rule_name: string
          rule_type: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          match_config?: Json
          priority?: number | null
          rule_name?: string
          rule_type?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_matching_rules_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_matching_rules_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_matching_rules_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_matching_rules_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          id: number
          permission: Database["public"]["Enums"]["app_permissions"]
          role: string
        }
        Insert: {
          id?: number
          permission: Database["public"]["Enums"]["app_permissions"]
          role: string
        }
        Update: {
          id?: number
          permission?: Database["public"]["Enums"]["app_permissions"]
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_role_fkey"
            columns: ["role"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["name"]
          },
        ]
      }
      roles: {
        Row: {
          description: string | null
          hierarchy_level: number
          name: string
        }
        Insert: {
          description?: string | null
          hierarchy_level: number
          name: string
        }
        Update: {
          description?: string | null
          hierarchy_level?: number
          name?: string
        }
        Relationships: []
      }
      service_types: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          last_modified: string
          service_type: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          last_modified?: string
          service_type: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          last_modified?: string
          service_type?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      service_types_backup: {
        Row: {
          account_id: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string | null
          last_modified: string | null
          service_type: string | null
          updated_by: string | null
        }
        Insert: {
          account_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string | null
          last_modified?: string | null
          service_type?: string | null
          updated_by?: string | null
        }
        Update: {
          account_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string | null
          last_modified?: string | null
          service_type?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      shipment_audit_log: {
        Row: {
          account_id: string
          change_source: Database["public"]["Enums"]["shipment_change_source"]
          changed_by: string | null
          created_at: string
          field_name: string
          id: string
          master_bill_id: string | null
          new_value: string | null
          old_value: string | null
          reason: string | null
          shipment_id: string | null
        }
        Insert: {
          account_id: string
          change_source?: Database["public"]["Enums"]["shipment_change_source"]
          changed_by?: string | null
          created_at?: string
          field_name: string
          id?: string
          master_bill_id?: string | null
          new_value?: string | null
          old_value?: string | null
          reason?: string | null
          shipment_id?: string | null
        }
        Update: {
          account_id?: string
          change_source?: Database["public"]["Enums"]["shipment_change_source"]
          changed_by?: string | null
          created_at?: string
          field_name?: string
          id?: string
          master_bill_id?: string | null
          new_value?: string | null
          old_value?: string | null
          reason?: string | null
          shipment_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shipment_audit_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_audit_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "shipment_audit_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_audit_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_audit_log_master_bill_id_fkey"
            columns: ["master_bill_id"]
            isOneToOne: false
            referencedRelation: "master_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_audit_log_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      shipment_comments: {
        Row: {
          account_id: string
          assignee_account_id: string | null
          assignee_user_id: string | null
          content: string
          created_at: string | null
          created_by: string | null
          due_date: string | null
          id: string
          is_action_item: boolean
          purchase_order_id: string | null
          resolved_at: string | null
          resolved_by: string | null
          scope: string
          shipment_id: string
          task_category_id: string | null
          task_status: Database["public"]["Enums"]["task_status"] | null
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          account_id: string
          assignee_account_id?: string | null
          assignee_user_id?: string | null
          content: string
          created_at?: string | null
          created_by?: string | null
          due_date?: string | null
          id?: string
          is_action_item?: boolean
          purchase_order_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          scope?: string
          shipment_id: string
          task_category_id?: string | null
          task_status?: Database["public"]["Enums"]["task_status"] | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          account_id?: string
          assignee_account_id?: string | null
          assignee_user_id?: string | null
          content?: string
          created_at?: string | null
          created_by?: string | null
          due_date?: string | null
          id?: string
          is_action_item?: boolean
          purchase_order_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          scope?: string
          shipment_id?: string
          task_category_id?: string | null
          task_status?: Database["public"]["Enums"]["task_status"] | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shipment_comments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_comments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "shipment_comments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_comments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_comments_assignee_account_id_fkey"
            columns: ["assignee_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_comments_assignee_account_id_fkey"
            columns: ["assignee_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "shipment_comments_assignee_account_id_fkey"
            columns: ["assignee_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_comments_assignee_account_id_fkey"
            columns: ["assignee_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_comments_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_comments_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_comments_task_category_id_fkey"
            columns: ["task_category_id"]
            isOneToOne: false
            referencedRelation: "task_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      shipment_containers: {
        Row: {
          account_id: string
          container_loading_date: string | null
          container_number: string
          container_type: string | null
          created_at: string
          empty_pickup_date: string | null
          gate_in_date: string | null
          id: string
          seal_number: string | null
          shipment_id: string
        }
        Insert: {
          account_id: string
          container_loading_date?: string | null
          container_number: string
          container_type?: string | null
          created_at?: string
          empty_pickup_date?: string | null
          gate_in_date?: string | null
          id?: string
          seal_number?: string | null
          shipment_id: string
        }
        Update: {
          account_id?: string
          container_loading_date?: string | null
          container_number?: string
          container_type?: string | null
          created_at?: string
          empty_pickup_date?: string | null
          gate_in_date?: string | null
          id?: string
          seal_number?: string | null
          shipment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_containers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_containers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "shipment_containers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_containers_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_containers_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      shipment_documents: {
        Row: {
          account_id: string
          created_at: string
          custom_type_label: string | null
          deleted_at: string | null
          deleted_by: string | null
          document_type: Database["public"]["Enums"]["shipment_document_type"]
          entity_id: string
          entity_type: Database["public"]["Enums"]["document_entity_type"]
          file_name: string
          file_path: string
          file_size: number
          id: string
          mime_type: string
          status: Database["public"]["Enums"]["shipment_document_status"]
          superseded_at: string | null
          superseded_by_id: string | null
          updated_at: string
          uploaded_by: string | null
          version_number: number
          visible_to_lsp: boolean
        }
        Insert: {
          account_id: string
          created_at?: string
          custom_type_label?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          document_type: Database["public"]["Enums"]["shipment_document_type"]
          entity_id: string
          entity_type: Database["public"]["Enums"]["document_entity_type"]
          file_name: string
          file_path: string
          file_size: number
          id?: string
          mime_type: string
          status?: Database["public"]["Enums"]["shipment_document_status"]
          superseded_at?: string | null
          superseded_by_id?: string | null
          updated_at?: string
          uploaded_by?: string | null
          version_number?: number
          visible_to_lsp?: boolean
        }
        Update: {
          account_id?: string
          created_at?: string
          custom_type_label?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          document_type?: Database["public"]["Enums"]["shipment_document_type"]
          entity_id?: string
          entity_type?: Database["public"]["Enums"]["document_entity_type"]
          file_name?: string
          file_path?: string
          file_size?: number
          id?: string
          mime_type?: string
          status?: Database["public"]["Enums"]["shipment_document_status"]
          superseded_at?: string | null
          superseded_by_id?: string | null
          updated_at?: string
          uploaded_by?: string | null
          version_number?: number
          visible_to_lsp?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "shipment_documents_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_documents_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "shipment_documents_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_documents_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_documents_superseded_by_id_fkey"
            columns: ["superseded_by_id"]
            isOneToOne: false
            referencedRelation: "shipment_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      shipment_email_imports: {
        Row: {
          account_id: string
          attachment_file_name: string | null
          created_at: string
          error_message: string | null
          id: string
          incoming_email_id: string
          processed_at: string | null
          rejection_reason: string | null
          sender: string | null
          status: string
          summary: Json | null
          updated_at: string
        }
        Insert: {
          account_id: string
          attachment_file_name?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          incoming_email_id: string
          processed_at?: string | null
          rejection_reason?: string | null
          sender?: string | null
          status?: string
          summary?: Json | null
          updated_at?: string
        }
        Update: {
          account_id?: string
          attachment_file_name?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          incoming_email_id?: string
          processed_at?: string | null
          rejection_reason?: string | null
          sender?: string | null
          status?: string
          summary?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_email_imports_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_email_imports_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "shipment_email_imports_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_email_imports_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_email_imports_incoming_email_id_fkey"
            columns: ["incoming_email_id"]
            isOneToOne: true
            referencedRelation: "incoming_emails"
            referencedColumns: ["id"]
          },
        ]
      }
      shipment_eta_history: {
        Row: {
          account_id: string
          change_source: Database["public"]["Enums"]["shipment_change_source"]
          changed_by: string | null
          created_at: string
          field_name: string
          id: string
          is_initial: boolean
          master_bill_id: string | null
          new_value: string
          previous_value: string | null
          shipment_id: string | null
        }
        Insert: {
          account_id: string
          change_source?: Database["public"]["Enums"]["shipment_change_source"]
          changed_by?: string | null
          created_at?: string
          field_name: string
          id?: string
          is_initial?: boolean
          master_bill_id?: string | null
          new_value: string
          previous_value?: string | null
          shipment_id?: string | null
        }
        Update: {
          account_id?: string
          change_source?: Database["public"]["Enums"]["shipment_change_source"]
          changed_by?: string | null
          created_at?: string
          field_name?: string
          id?: string
          is_initial?: boolean
          master_bill_id?: string | null
          new_value?: string
          previous_value?: string | null
          shipment_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shipment_eta_history_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_eta_history_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "shipment_eta_history_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_eta_history_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_eta_history_master_bill_id_fkey"
            columns: ["master_bill_id"]
            isOneToOne: false
            referencedRelation: "master_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_eta_history_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "shipments"
            referencedColumns: ["id"]
          },
        ]
      }
      shipment_lead_time_config: {
        Row: {
          account_id: string
          created_at: string
          destination_days: number
          id: string
          lane_destination: string | null
          lane_origin: string | null
          last_modified: string
          origin_days: number
          p2p_days: number | null
          risk_threshold_days: number
        }
        Insert: {
          account_id: string
          created_at?: string
          destination_days?: number
          id?: string
          lane_destination?: string | null
          lane_origin?: string | null
          last_modified?: string
          origin_days?: number
          p2p_days?: number | null
          risk_threshold_days?: number
        }
        Update: {
          account_id?: string
          created_at?: string
          destination_days?: number
          id?: string
          lane_destination?: string | null
          lane_origin?: string | null
          last_modified?: string
          origin_days?: number
          p2p_days?: number | null
          risk_threshold_days?: number
        }
        Relationships: [
          {
            foreignKeyName: "shipment_lead_time_config_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_lead_time_config_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "shipment_lead_time_config_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipment_lead_time_config_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      shipments: {
        Row: {
          account_id: string
          actual_delivery_date: string | null
          ata: string | null
          atd: string | null
          booking_date: string | null
          container_loading_date: string | null
          container_number: string | null
          created_at: string
          created_by: string | null
          customs_clearance_date: string | null
          destination_location: string | null
          destination_location_code: string | null
          empty_pickup_date: string | null
          empty_return_date: string | null
          eta: string | null
          etd: string | null
          gate_in_date: string | null
          id: string
          is_at_risk: boolean
          last_modified: string
          master_bill_id: string | null
          notes: string | null
          order_placement_date: string | null
          origin_location: string | null
          origin_location_code: string | null
          phase: Database["public"]["Enums"]["shipment_phase"]
          po_link_status: Database["public"]["Enums"]["shipment_po_link_status"]
          po_number: string | null
          raw_po_reference: string | null
          risk_reason: string | null
          shipment_number: string | null
          status: Database["public"]["Enums"]["shipment_status"]
          target_delivery_date: string | null
          target_delivery_date_source: Database["public"]["Enums"]["shipment_change_source"]
          updated_by: string | null
          vendor_relationship_id: string | null
        }
        Insert: {
          account_id: string
          actual_delivery_date?: string | null
          ata?: string | null
          atd?: string | null
          booking_date?: string | null
          container_loading_date?: string | null
          container_number?: string | null
          created_at?: string
          created_by?: string | null
          customs_clearance_date?: string | null
          destination_location?: string | null
          destination_location_code?: string | null
          empty_pickup_date?: string | null
          empty_return_date?: string | null
          eta?: string | null
          etd?: string | null
          gate_in_date?: string | null
          id?: string
          is_at_risk?: boolean
          last_modified?: string
          master_bill_id?: string | null
          notes?: string | null
          order_placement_date?: string | null
          origin_location?: string | null
          origin_location_code?: string | null
          phase?: Database["public"]["Enums"]["shipment_phase"]
          po_link_status?: Database["public"]["Enums"]["shipment_po_link_status"]
          po_number?: string | null
          raw_po_reference?: string | null
          risk_reason?: string | null
          shipment_number?: string | null
          status?: Database["public"]["Enums"]["shipment_status"]
          target_delivery_date?: string | null
          target_delivery_date_source?: Database["public"]["Enums"]["shipment_change_source"]
          updated_by?: string | null
          vendor_relationship_id?: string | null
        }
        Update: {
          account_id?: string
          actual_delivery_date?: string | null
          ata?: string | null
          atd?: string | null
          booking_date?: string | null
          container_loading_date?: string | null
          container_number?: string | null
          created_at?: string
          created_by?: string | null
          customs_clearance_date?: string | null
          destination_location?: string | null
          destination_location_code?: string | null
          empty_pickup_date?: string | null
          empty_return_date?: string | null
          eta?: string | null
          etd?: string | null
          gate_in_date?: string | null
          id?: string
          is_at_risk?: boolean
          last_modified?: string
          master_bill_id?: string | null
          notes?: string | null
          order_placement_date?: string | null
          origin_location?: string | null
          origin_location_code?: string | null
          phase?: Database["public"]["Enums"]["shipment_phase"]
          po_link_status?: Database["public"]["Enums"]["shipment_po_link_status"]
          po_number?: string | null
          raw_po_reference?: string | null
          risk_reason?: string | null
          shipment_number?: string | null
          status?: Database["public"]["Enums"]["shipment_status"]
          target_delivery_date?: string | null
          target_delivery_date_source?: Database["public"]["Enums"]["shipment_change_source"]
          updated_by?: string | null
          vendor_relationship_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shipments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "shipments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipments_master_bill_id_fkey"
            columns: ["master_bill_id"]
            isOneToOne: false
            referencedRelation: "master_bills"
            referencedColumns: ["id"]
          },
        ]
      }
      shipper_account_applications: {
        Row: {
          application_data: Json | null
          application_status: string
          billing_cycle: string | null
          business_registration_number: string | null
          company_address: string | null
          company_description: string | null
          company_email: string | null
          company_name: string
          company_phone: string | null
          contact_address: string | null
          contact_phone: string | null
          created_account_id: string | null
          created_at: string | null
          id: string
          rejection_reason: string | null
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          selected_tier_id: string | null
          status: string | null
          submitted_at: string | null
          tax_id: string | null
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          application_data?: Json | null
          application_status?: string
          billing_cycle?: string | null
          business_registration_number?: string | null
          company_address?: string | null
          company_description?: string | null
          company_email?: string | null
          company_name: string
          company_phone?: string | null
          contact_address?: string | null
          contact_phone?: string | null
          created_account_id?: string | null
          created_at?: string | null
          id?: string
          rejection_reason?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          selected_tier_id?: string | null
          status?: string | null
          submitted_at?: string | null
          tax_id?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          application_data?: Json | null
          application_status?: string
          billing_cycle?: string | null
          business_registration_number?: string | null
          company_address?: string | null
          company_description?: string | null
          company_email?: string | null
          company_name?: string
          company_phone?: string | null
          contact_address?: string | null
          contact_phone?: string | null
          created_account_id?: string | null
          created_at?: string | null
          id?: string
          rejection_reason?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          selected_tier_id?: string | null
          status?: string | null
          submitted_at?: string | null
          tax_id?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shipper_account_applications_created_account_id_fkey"
            columns: ["created_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipper_account_applications_created_account_id_fkey"
            columns: ["created_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "shipper_account_applications_created_account_id_fkey"
            columns: ["created_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipper_account_applications_created_account_id_fkey"
            columns: ["created_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipper_account_applications_selected_tier_id_fkey"
            columns: ["selected_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tier_limits_view"
            referencedColumns: ["pricing_tier_id"]
          },
          {
            foreignKeyName: "shipper_account_applications_selected_tier_id_fkey"
            columns: ["selected_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      shipper_profiles: {
        Row: {
          account_id: string
          address: Json | null
          annual_shipping_volume: string | null
          annual_spend_usd: number | null
          average_shipment_value: number | null
          billing_address: Json | null
          billing_email: string | null
          billing_phone: string | null
          business_registration_number: string | null
          certifications: Json | null
          company_size: string | null
          country_code: string | null
          created_at: string | null
          created_by: string | null
          date_established: string | null
          description: string | null
          id: string
          industry_type: string[] | null
          integration_settings: Json | null
          is_active: boolean | null
          kyc_status: string | null
          kyc_verified_at: string | null
          kyc_verified_by: string | null
          legal_name: string
          logo_url: string | null
          notification_preferences: Json | null
          onboarding_completed: boolean | null
          onboarding_completed_at: string | null
          preferred_incoterms: string[] | null
          preferred_lanes: Json | null
          preferred_shipping_modes: string[] | null
          primary_commodities: string[] | null
          primary_contact_email: string | null
          primary_contact_name: string | null
          primary_contact_phone: string | null
          primary_tax_id_type:
            | Database["public"]["Enums"]["tax_identifier_type"]
            | null
          profile_completion_percentage: number | null
          tax_id: string
          tax_identifiers: Json | null
          total_shipments_processed: number | null
          total_spend_all_time: number | null
          total_spend_ytd: number | null
          trading_name: string | null
          typical_shipment_frequency: string | null
          updated_at: string | null
          updated_by: string | null
          website_url: string | null
        }
        Insert: {
          account_id: string
          address?: Json | null
          annual_shipping_volume?: string | null
          annual_spend_usd?: number | null
          average_shipment_value?: number | null
          billing_address?: Json | null
          billing_email?: string | null
          billing_phone?: string | null
          business_registration_number?: string | null
          certifications?: Json | null
          company_size?: string | null
          country_code?: string | null
          created_at?: string | null
          created_by?: string | null
          date_established?: string | null
          description?: string | null
          id?: string
          industry_type?: string[] | null
          integration_settings?: Json | null
          is_active?: boolean | null
          kyc_status?: string | null
          kyc_verified_at?: string | null
          kyc_verified_by?: string | null
          legal_name: string
          logo_url?: string | null
          notification_preferences?: Json | null
          onboarding_completed?: boolean | null
          onboarding_completed_at?: string | null
          preferred_incoterms?: string[] | null
          preferred_lanes?: Json | null
          preferred_shipping_modes?: string[] | null
          primary_commodities?: string[] | null
          primary_contact_email?: string | null
          primary_contact_name?: string | null
          primary_contact_phone?: string | null
          primary_tax_id_type?:
            | Database["public"]["Enums"]["tax_identifier_type"]
            | null
          profile_completion_percentage?: number | null
          tax_id: string
          tax_identifiers?: Json | null
          total_shipments_processed?: number | null
          total_spend_all_time?: number | null
          total_spend_ytd?: number | null
          trading_name?: string | null
          typical_shipment_frequency?: string | null
          updated_at?: string | null
          updated_by?: string | null
          website_url?: string | null
        }
        Update: {
          account_id?: string
          address?: Json | null
          annual_shipping_volume?: string | null
          annual_spend_usd?: number | null
          average_shipment_value?: number | null
          billing_address?: Json | null
          billing_email?: string | null
          billing_phone?: string | null
          business_registration_number?: string | null
          certifications?: Json | null
          company_size?: string | null
          country_code?: string | null
          created_at?: string | null
          created_by?: string | null
          date_established?: string | null
          description?: string | null
          id?: string
          industry_type?: string[] | null
          integration_settings?: Json | null
          is_active?: boolean | null
          kyc_status?: string | null
          kyc_verified_at?: string | null
          kyc_verified_by?: string | null
          legal_name?: string
          logo_url?: string | null
          notification_preferences?: Json | null
          onboarding_completed?: boolean | null
          onboarding_completed_at?: string | null
          preferred_incoterms?: string[] | null
          preferred_lanes?: Json | null
          preferred_shipping_modes?: string[] | null
          primary_commodities?: string[] | null
          primary_contact_email?: string | null
          primary_contact_name?: string | null
          primary_contact_phone?: string | null
          primary_tax_id_type?:
            | Database["public"]["Enums"]["tax_identifier_type"]
            | null
          profile_completion_percentage?: number | null
          tax_id?: string
          tax_identifiers?: Json | null
          total_shipments_processed?: number | null
          total_spend_all_time?: number | null
          total_spend_ytd?: number | null
          trading_name?: string | null
          typical_shipment_frequency?: string | null
          updated_at?: string | null
          updated_by?: string | null
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shipper_profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipper_profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "shipper_profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shipper_profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      subcontractor_charge_code_markups: {
        Row: {
          charge_code_id: string
          conditions: Json | null
          created_at: string
          created_by: string | null
          effective_from: string | null
          effective_to: string | null
          fixed_markup_amount: number | null
          id: string
          is_active: boolean | null
          markup_percentage: number
          markup_type: string
          maximum_markup_amount: number | null
          minimum_markup_amount: number | null
          priority: number | null
          subcontractor_relationship_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          charge_code_id: string
          conditions?: Json | null
          created_at?: string
          created_by?: string | null
          effective_from?: string | null
          effective_to?: string | null
          fixed_markup_amount?: number | null
          id?: string
          is_active?: boolean | null
          markup_percentage?: number
          markup_type?: string
          maximum_markup_amount?: number | null
          minimum_markup_amount?: number | null
          priority?: number | null
          subcontractor_relationship_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          charge_code_id?: string
          conditions?: Json | null
          created_at?: string
          created_by?: string | null
          effective_from?: string | null
          effective_to?: string | null
          fixed_markup_amount?: number | null
          id?: string
          is_active?: boolean | null
          markup_percentage?: number
          markup_type?: string
          maximum_markup_amount?: number | null
          minimum_markup_amount?: number | null
          priority?: number | null
          subcontractor_relationship_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subcontractor_charge_code_mar_subcontractor_relationship_i_fkey"
            columns: ["subcontractor_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_subcontractors_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_charge_code_mar_subcontractor_relationship_i_fkey"
            columns: ["subcontractor_relationship_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["relationship_id"]
          },
          {
            foreignKeyName: "subcontractor_charge_code_mar_subcontractor_relationship_i_fkey"
            columns: ["subcontractor_relationship_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_relationships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_charge_code_markups_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      subcontractor_invitations: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          invitation_message: string | null
          invitation_token: string
          primary_lsp_account_id: string
          responded_at: string | null
          status: string
          subcontractor_account_id: string | null
          subcontractor_email: string
          subcontractor_name: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          invitation_message?: string | null
          invitation_token?: string
          primary_lsp_account_id: string
          responded_at?: string | null
          status?: string
          subcontractor_account_id?: string | null
          subcontractor_email: string
          subcontractor_name: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          invitation_message?: string | null
          invitation_token?: string
          primary_lsp_account_id?: string
          responded_at?: string | null
          status?: string
          subcontractor_account_id?: string | null
          subcontractor_email?: string
          subcontractor_name?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subcontractor_invitations_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_invitations_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "subcontractor_invitations_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_invitations_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_invitations_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_invitations_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "subcontractor_invitations_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_invitations_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      subcontractor_relationships: {
        Row: {
          created_at: string
          created_by: string | null
          credit_limit: number | null
          id: string
          markup_percentage: number | null
          markup_type: string | null
          on_time_delivery_rate: number | null
          payment_terms: string | null
          performance_score: number | null
          primary_contact_email: string | null
          primary_contact_name: string | null
          primary_contact_phone: string | null
          primary_lsp_account_id: string
          quality_rating: number | null
          relationship_data: Json | null
          status: string
          subcontractor_account_id: string
          subcontractor_code: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          credit_limit?: number | null
          id?: string
          markup_percentage?: number | null
          markup_type?: string | null
          on_time_delivery_rate?: number | null
          payment_terms?: string | null
          performance_score?: number | null
          primary_contact_email?: string | null
          primary_contact_name?: string | null
          primary_contact_phone?: string | null
          primary_lsp_account_id: string
          quality_rating?: number | null
          relationship_data?: Json | null
          status?: string
          subcontractor_account_id: string
          subcontractor_code: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          credit_limit?: number | null
          id?: string
          markup_percentage?: number | null
          markup_type?: string | null
          on_time_delivery_rate?: number | null
          payment_terms?: string | null
          performance_score?: number | null
          primary_contact_email?: string | null
          primary_contact_name?: string | null
          primary_contact_phone?: string | null
          primary_lsp_account_id?: string
          quality_rating?: number | null
          relationship_data?: Json | null
          status?: string
          subcontractor_account_id?: string
          subcontractor_code?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_items: {
        Row: {
          created_at: string
          id: string
          interval: string
          interval_count: number
          price_amount: number | null
          product_id: string
          quantity: number
          subscription_id: string
          type: Database["public"]["Enums"]["subscription_item_type"]
          updated_at: string
          variant_id: string
        }
        Insert: {
          created_at?: string
          id: string
          interval: string
          interval_count: number
          price_amount?: number | null
          product_id: string
          quantity?: number
          subscription_id: string
          type: Database["public"]["Enums"]["subscription_item_type"]
          updated_at?: string
          variant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          interval?: string
          interval_count?: number
          price_amount?: number | null
          product_id?: string
          quantity?: number
          subscription_id?: string
          type?: Database["public"]["Enums"]["subscription_item_type"]
          updated_at?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_items_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_requests: {
        Row: {
          account_id: string
          activated_at: string | null
          activated_by: string | null
          created_at: string
          id: string
          metadata: Json | null
          plan_interval: string
          pricing_tier_id: string
          requested_at: string
          requested_by: string | null
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          subscription_id: string | null
          updated_at: string
        }
        Insert: {
          account_id: string
          activated_at?: string | null
          activated_by?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          plan_interval: string
          pricing_tier_id: string
          requested_at?: string
          requested_by?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          subscription_id?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string
          activated_at?: string | null
          activated_by?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          plan_interval?: string
          pricing_tier_id?: string
          requested_at?: string
          requested_by?: string | null
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          subscription_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "subscription_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_requests_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tier_limits_view"
            referencedColumns: ["pricing_tier_id"]
          },
          {
            foreignKeyName: "subscription_requests_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          account_id: string
          active: boolean
          billing_customer_id: number
          billing_provider: Database["public"]["Enums"]["billing_provider"]
          cancel_at_period_end: boolean
          created_at: string
          currency: string
          id: string
          period_ends_at: string
          period_starts_at: string
          status: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at: string | null
          trial_starts_at: string | null
          updated_at: string
        }
        Insert: {
          account_id: string
          active: boolean
          billing_customer_id: number
          billing_provider: Database["public"]["Enums"]["billing_provider"]
          cancel_at_period_end: boolean
          created_at?: string
          currency: string
          id: string
          period_ends_at: string
          period_starts_at: string
          status: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at?: string | null
          trial_starts_at?: string | null
          updated_at?: string
        }
        Update: {
          account_id?: string
          active?: boolean
          billing_customer_id?: number
          billing_provider?: Database["public"]["Enums"]["billing_provider"]
          cancel_at_period_end?: boolean
          created_at?: string
          currency?: string
          id?: string
          period_ends_at?: string
          period_starts_at?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at?: string | null
          trial_starts_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "subscriptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_billing_customer_id_fkey"
            columns: ["billing_customer_id"]
            isOneToOne: false
            referencedRelation: "billing_customers"
            referencedColumns: ["id"]
          },
        ]
      }
      system_audit_log: {
        Row: {
          action: string
          entity_id: string
          entity_snapshot: Json | null
          entity_type: string
          id: string
          ip_address: unknown
          metadata: Json | null
          performed_at: string
          performed_by: string | null
          performed_by_email: string | null
          reason: string | null
          user_agent: string | null
        }
        Insert: {
          action: string
          entity_id: string
          entity_snapshot?: Json | null
          entity_type: string
          id?: string
          ip_address?: unknown
          metadata?: Json | null
          performed_at?: string
          performed_by?: string | null
          performed_by_email?: string | null
          reason?: string | null
          user_agent?: string | null
        }
        Update: {
          action?: string
          entity_id?: string
          entity_snapshot?: Json | null
          entity_type?: string
          id?: string
          ip_address?: unknown
          metadata?: Json | null
          performed_at?: string
          performed_by?: string | null
          performed_by_email?: string | null
          reason?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      task_categories: {
        Row: {
          account_id: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_default: boolean
          name: string
          updated_at: string
        }
        Insert: {
          account_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_default?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_default?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_categories_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_categories_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "task_categories_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_categories_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_jurisdictions: {
        Row: {
          code: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      tax_types: {
        Row: {
          code: string
          created_at: string
          default_rate: number | null
          description: string | null
          id: string
          is_active: boolean
          jurisdiction_id: string
          name: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          default_rate?: number | null
          description?: string | null
          id?: string
          is_active?: boolean
          jurisdiction_id: string
          name: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          default_rate?: number | null
          description?: string | null
          id?: string
          is_active?: boolean
          jurisdiction_id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tax_types_jurisdiction_id_fkey"
            columns: ["jurisdiction_id"]
            isOneToOne: false
            referencedRelation: "tax_jurisdictions"
            referencedColumns: ["id"]
          },
        ]
      }
      template_update_affected_cards: {
        Row: {
          batch_id: string
          created_at: string | null
          id: string
          new_version_id: string | null
          original_version_id: string | null
          rate_card_id: string
          skip_reason: string | null
          status: string | null
        }
        Insert: {
          batch_id: string
          created_at?: string | null
          id?: string
          new_version_id?: string | null
          original_version_id?: string | null
          rate_card_id: string
          skip_reason?: string | null
          status?: string | null
        }
        Update: {
          batch_id?: string
          created_at?: string | null
          id?: string
          new_version_id?: string | null
          original_version_id?: string | null
          rate_card_id?: string
          skip_reason?: string | null
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "template_update_affected_cards_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "template_update_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_new_version_id_fkey"
            columns: ["new_version_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_new_version_id_fkey"
            columns: ["new_version_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_new_version_id_fkey"
            columns: ["new_version_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_new_version_id_fkey"
            columns: ["new_version_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_new_version_id_fkey"
            columns: ["new_version_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_new_version_id_fkey"
            columns: ["new_version_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_new_version_id_fkey"
            columns: ["new_version_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_new_version_id_fkey"
            columns: ["new_version_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_new_version_id_fkey"
            columns: ["new_version_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_new_version_id_fkey"
            columns: ["new_version_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_original_version_id_fkey"
            columns: ["original_version_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_original_version_id_fkey"
            columns: ["original_version_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_original_version_id_fkey"
            columns: ["original_version_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_original_version_id_fkey"
            columns: ["original_version_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_original_version_id_fkey"
            columns: ["original_version_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_original_version_id_fkey"
            columns: ["original_version_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_original_version_id_fkey"
            columns: ["original_version_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_original_version_id_fkey"
            columns: ["original_version_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_original_version_id_fkey"
            columns: ["original_version_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_original_version_id_fkey"
            columns: ["original_version_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_affected_cards_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
        ]
      }
      template_update_batches: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          processed_at: string | null
          status: string | null
          template_id: string
          update_notes: string | null
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          processed_at?: string | null
          status?: string | null
          template_id: string
          update_notes?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          processed_at?: string | null
          status?: string | null
          template_id?: string
          update_notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "template_update_batches_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_update_batches_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "charge_templates_with_usage"
            referencedColumns: ["id"]
          },
        ]
      }
      transport_mode_container_mappings: {
        Row: {
          container_sizes: string[] | null
          container_type: string
          created_at: string | null
          display_order: number | null
          id: string
          requires_size_selection: boolean | null
          transport_mode_id: string
          updated_at: string | null
          weight_breaks: string[] | null
        }
        Insert: {
          container_sizes?: string[] | null
          container_type: string
          created_at?: string | null
          display_order?: number | null
          id?: string
          requires_size_selection?: boolean | null
          transport_mode_id: string
          updated_at?: string | null
          weight_breaks?: string[] | null
        }
        Update: {
          container_sizes?: string[] | null
          container_type?: string
          created_at?: string | null
          display_order?: number | null
          id?: string
          requires_size_selection?: boolean | null
          transport_mode_id?: string
          updated_at?: string | null
          weight_breaks?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "transport_mode_container_mappings_transport_mode_id_fkey"
            columns: ["transport_mode_id"]
            isOneToOne: false
            referencedRelation: "transport_modes"
            referencedColumns: ["id"]
          },
        ]
      }
      transport_modes: {
        Row: {
          description: string | null
          id: string
          last_modified: string
          transport_mode: Database["public"]["Enums"]["transport_mode"]
        }
        Insert: {
          description?: string | null
          id?: string
          last_modified?: string
          transport_mode: Database["public"]["Enums"]["transport_mode"]
        }
        Update: {
          description?: string | null
          id?: string
          last_modified?: string
          transport_mode?: Database["public"]["Enums"]["transport_mode"]
        }
        Relationships: []
      }
      units_of_measurement: {
        Row: {
          base_unit: string | null
          conversion_factor: number | null
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean | null
          uom_code: string
          uom_name: string
          uom_type: Database["public"]["Enums"]["uom_type"]
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          base_unit?: string | null
          conversion_factor?: number | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          uom_code: string
          uom_name: string
          uom_type: Database["public"]["Enums"]["uom_type"]
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          base_unit?: string | null
          conversion_factor?: number | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          uom_code?: string
          uom_name?: string
          uom_type?: Database["public"]["Enums"]["uom_type"]
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      unlocode_countries: {
        Row: {
          continent_code: string | null
          country_code_2: string
          country_code_3: string | null
          country_name: string
          created_at: string | null
          id: string
          is_active: boolean | null
          updated_at: string | null
        }
        Insert: {
          continent_code?: string | null
          country_code_2: string
          country_code_3?: string | null
          country_name: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          updated_at?: string | null
        }
        Update: {
          continent_code?: string | null
          country_code_2?: string
          country_code_3?: string | null
          country_name?: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          updated_at?: string | null
        }
        Relationships: []
      }
      unlocode_locations: {
        Row: {
          country_code: string
          created_at: string | null
          date_added: string | null
          date_updated: string | null
          function_codes: string | null
          id: string
          is_active: boolean | null
          is_airport: boolean | null
          is_port: boolean | null
          is_rail_terminal: boolean | null
          is_road_terminal: boolean | null
          latitude: number | null
          location_code: string
          location_name: string
          location_name_wo_diacritics: string | null
          longitude: number | null
          status: string | null
          subdivision: string | null
          time_zone: string | null
          unlocode: string
          updated_at: string | null
        }
        Insert: {
          country_code: string
          created_at?: string | null
          date_added?: string | null
          date_updated?: string | null
          function_codes?: string | null
          id?: string
          is_active?: boolean | null
          is_airport?: boolean | null
          is_port?: boolean | null
          is_rail_terminal?: boolean | null
          is_road_terminal?: boolean | null
          latitude?: number | null
          location_code: string
          location_name: string
          location_name_wo_diacritics?: string | null
          longitude?: number | null
          status?: string | null
          subdivision?: string | null
          time_zone?: string | null
          unlocode: string
          updated_at?: string | null
        }
        Update: {
          country_code?: string
          created_at?: string | null
          date_added?: string | null
          date_updated?: string | null
          function_codes?: string | null
          id?: string
          is_active?: boolean | null
          is_airport?: boolean | null
          is_port?: boolean | null
          is_rail_terminal?: boolean | null
          is_road_terminal?: boolean | null
          latitude?: number | null
          location_code?: string
          location_name?: string
          location_name_wo_diacritics?: string | null
          longitude?: number | null
          status?: string | null
          subdivision?: string | null
          time_zone?: string | null
          unlocode?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "unlocode_locations_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "unlocode_countries"
            referencedColumns: ["country_code_2"]
          },
        ]
      }
      usage_alerts: {
        Row: {
          account_id: string
          created_at: string | null
          id: string
          metric_type: Database["public"]["Enums"]["usage_metric_type"]
          notified_at: string | null
          threshold_percentage: number
        }
        Insert: {
          account_id: string
          created_at?: string | null
          id?: string
          metric_type: Database["public"]["Enums"]["usage_metric_type"]
          notified_at?: string | null
          threshold_percentage: number
        }
        Update: {
          account_id?: string
          created_at?: string | null
          id?: string
          metric_type?: Database["public"]["Enums"]["usage_metric_type"]
          notified_at?: string | null
          threshold_percentage?: number
        }
        Relationships: [
          {
            foreignKeyName: "usage_alerts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_alerts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "usage_alerts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_alerts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_email_log: {
        Row: {
          account_id: string
          billing_period_start: string | null
          email_body: string
          email_sent_to: string
          email_sequence_id: string
          email_subject: string
          id: string
          metadata: Json | null
          metric_type: string
          sent_at: string | null
          threshold_percentage: number | null
        }
        Insert: {
          account_id: string
          billing_period_start?: string | null
          email_body: string
          email_sent_to: string
          email_sequence_id: string
          email_subject: string
          id?: string
          metadata?: Json | null
          metric_type: string
          sent_at?: string | null
          threshold_percentage?: number | null
        }
        Update: {
          account_id?: string
          billing_period_start?: string | null
          email_body?: string
          email_sent_to?: string
          email_sequence_id?: string
          email_subject?: string
          id?: string
          metadata?: Json | null
          metric_type?: string
          sent_at?: string | null
          threshold_percentage?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "usage_email_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_email_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "usage_email_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_email_log_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_email_log_email_sequence_id_fkey"
            columns: ["email_sequence_id"]
            isOneToOne: false
            referencedRelation: "usage_email_sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_email_sequences: {
        Row: {
          created_at: string | null
          description: string | null
          email_subject: string
          email_template: string
          id: string
          is_active: boolean | null
          metric_type: string | null
          name: string
          threshold_percentage: number | null
          trigger_type: string
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          description?: string | null
          email_subject: string
          email_template: string
          id?: string
          is_active?: boolean | null
          metric_type?: string | null
          name: string
          threshold_percentage?: number | null
          trigger_type: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          email_subject?: string
          email_template?: string
          id?: string
          is_active?: boolean | null
          metric_type?: string | null
          name?: string
          threshold_percentage?: number | null
          trigger_type?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      usage_events: {
        Row: {
          account_id: string | null
          created_at: string | null
          event_data: Json | null
          event_type: string
          id: string
          user_id: string | null
        }
        Insert: {
          account_id?: string | null
          created_at?: string | null
          event_data?: Json | null
          event_type: string
          id?: string
          user_id?: string | null
        }
        Update: {
          account_id?: string | null
          created_at?: string | null
          event_data?: Json | null
          event_type?: string
          id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "usage_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "usage_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_limits: {
        Row: {
          created_at: string | null
          id: string
          limit_value: number | null
          metric_type: Database["public"]["Enums"]["usage_metric_type"]
          overage_allowed: boolean | null
          overage_rate: number | null
          pricing_tier_id: string
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          limit_value?: number | null
          metric_type: Database["public"]["Enums"]["usage_metric_type"]
          overage_allowed?: boolean | null
          overage_rate?: number | null
          pricing_tier_id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          limit_value?: number | null
          metric_type?: Database["public"]["Enums"]["usage_metric_type"]
          overage_allowed?: boolean | null
          overage_rate?: number | null
          pricing_tier_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "usage_limits_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tier_limits_view"
            referencedColumns: ["pricing_tier_id"]
          },
          {
            foreignKeyName: "usage_limits_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_realtime_events: {
        Row: {
          account_id: string
          created_at: string | null
          event_type: string | null
          id: string
          metadata: Json | null
          metric_type: Database["public"]["Enums"]["usage_metric_type"]
          processed: boolean | null
          processed_at: string | null
          quantity: number
          user_id: string | null
        }
        Insert: {
          account_id: string
          created_at?: string | null
          event_type?: string | null
          id?: string
          metadata?: Json | null
          metric_type: Database["public"]["Enums"]["usage_metric_type"]
          processed?: boolean | null
          processed_at?: string | null
          quantity: number
          user_id?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string | null
          event_type?: string | null
          id?: string
          metadata?: Json | null
          metric_type?: Database["public"]["Enums"]["usage_metric_type"]
          processed?: boolean | null
          processed_at?: string | null
          quantity?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "usage_realtime_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_realtime_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "usage_realtime_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_realtime_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_tracking: {
        Row: {
          account_id: string
          created_at: string | null
          id: string
          metadata: Json | null
          metric_type: Database["public"]["Enums"]["usage_metric_type"]
          period_end: string
          period_start: string
          quantity: number
          unit: string
          updated_at: string | null
        }
        Insert: {
          account_id: string
          created_at?: string | null
          id?: string
          metadata?: Json | null
          metric_type: Database["public"]["Enums"]["usage_metric_type"]
          period_end: string
          period_start: string
          quantity?: number
          unit: string
          updated_at?: string | null
        }
        Update: {
          account_id?: string
          created_at?: string | null
          id?: string
          metadata?: Json | null
          metric_type?: Database["public"]["Enums"]["usage_metric_type"]
          period_end?: string
          period_start?: string
          quantity?: number
          unit?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "usage_tracking_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_tracking_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "usage_tracking_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_tracking_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      user_dashboard_widgets: {
        Row: {
          comparison_period: string | null
          config: Json | null
          created_at: string | null
          custom_date_range: Json | null
          id: string
          is_visible: boolean | null
          position: number
          size: string | null
          time_period: string | null
          updated_at: string | null
          user_id: string | null
          widget_id: string | null
        }
        Insert: {
          comparison_period?: string | null
          config?: Json | null
          created_at?: string | null
          custom_date_range?: Json | null
          id?: string
          is_visible?: boolean | null
          position: number
          size?: string | null
          time_period?: string | null
          updated_at?: string | null
          user_id?: string | null
          widget_id?: string | null
        }
        Update: {
          comparison_period?: string | null
          config?: Json | null
          created_at?: string | null
          custom_date_range?: Json | null
          id?: string
          is_visible?: boolean | null
          position?: number
          size?: string | null
          time_period?: string | null
          updated_at?: string | null
          user_id?: string | null
          widget_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_dashboard_widgets_widget_id_fkey"
            columns: ["widget_id"]
            isOneToOne: false
            referencedRelation: "dashboard_widgets"
            referencedColumns: ["id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          compact_mode: boolean | null
          created_at: string | null
          dashboard_layout: Json | null
          dashboard_view: string | null
          dashboard_view_mode: string | null
          date_format: string | null
          default_currency: string | null
          id: string
          language: string | null
          number_format: string | null
          saved_filters: Json | null
          saved_views: Json | null
          sidebar_collapsed: boolean | null
          timezone: string | null
          updated_at: string | null
          user_id: string | null
          widget_settings: Json | null
        }
        Insert: {
          compact_mode?: boolean | null
          created_at?: string | null
          dashboard_layout?: Json | null
          dashboard_view?: string | null
          dashboard_view_mode?: string | null
          date_format?: string | null
          default_currency?: string | null
          id?: string
          language?: string | null
          number_format?: string | null
          saved_filters?: Json | null
          saved_views?: Json | null
          sidebar_collapsed?: boolean | null
          timezone?: string | null
          updated_at?: string | null
          user_id?: string | null
          widget_settings?: Json | null
        }
        Update: {
          compact_mode?: boolean | null
          created_at?: string | null
          dashboard_layout?: Json | null
          dashboard_view?: string | null
          dashboard_view_mode?: string | null
          date_format?: string | null
          default_currency?: string | null
          id?: string
          language?: string | null
          number_format?: string | null
          saved_filters?: Json | null
          saved_views?: Json | null
          sidebar_collapsed?: boolean | null
          timezone?: string | null
          updated_at?: string | null
          user_id?: string | null
          widget_settings?: Json | null
        }
        Relationships: []
      }
      validation_audit_log: {
        Row: {
          action: string
          action_data: Json | null
          id: string
          invoice_id: string | null
          ip_address: unknown
          performed_at: string | null
          performed_by: string | null
          user_agent: string | null
          validation_result_id: string | null
        }
        Insert: {
          action: string
          action_data?: Json | null
          id?: string
          invoice_id?: string | null
          ip_address?: unknown
          performed_at?: string | null
          performed_by?: string | null
          user_agent?: string | null
          validation_result_id?: string | null
        }
        Update: {
          action?: string
          action_data?: Json | null
          id?: string
          invoice_id?: string | null
          ip_address?: unknown
          performed_at?: string | null
          performed_by?: string | null
          user_agent?: string | null
          validation_result_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "validation_audit_log_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoice_summary_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "validation_audit_log_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "validation_audit_log_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "validation_audit_log_validation_result_id_fkey"
            columns: ["validation_result_id"]
            isOneToOne: false
            referencedRelation: "invoice_validation_results"
            referencedColumns: ["id"]
          },
        ]
      }
      validation_exceptions: {
        Row: {
          account_id: string
          carrier_id: string | null
          charge_code_id: string | null
          created_at: string | null
          created_by: string | null
          destination_location_code: string | null
          exception_reason: string
          exception_type: string
          id: string
          is_active: boolean | null
          origin_location_code: string | null
          override_config: Json | null
          updated_at: string | null
          updated_by: string | null
          valid_from: string | null
          valid_to: string | null
        }
        Insert: {
          account_id: string
          carrier_id?: string | null
          charge_code_id?: string | null
          created_at?: string | null
          created_by?: string | null
          destination_location_code?: string | null
          exception_reason: string
          exception_type: string
          id?: string
          is_active?: boolean | null
          origin_location_code?: string | null
          override_config?: Json | null
          updated_at?: string | null
          updated_by?: string | null
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          account_id?: string
          carrier_id?: string | null
          charge_code_id?: string | null
          created_at?: string | null
          created_by?: string | null
          destination_location_code?: string | null
          exception_reason?: string
          exception_type?: string
          id?: string
          is_active?: boolean | null
          origin_location_code?: string | null
          override_config?: Json | null
          updated_at?: string | null
          updated_by?: string | null
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "validation_exceptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "validation_exceptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "validation_exceptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "validation_exceptions_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "validation_exceptions_carrier_id_fkey"
            columns: ["carrier_id"]
            isOneToOne: false
            referencedRelation: "carriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "validation_exceptions_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_charge_code_mappings: {
        Row: {
          created_at: string
          id: string
          trizel_charge_code_id: string
          updated_at: string
          vendor_account_id: string
          vendor_charge_code: string
        }
        Insert: {
          created_at?: string
          id?: string
          trizel_charge_code_id: string
          updated_at?: string
          vendor_account_id: string
          vendor_charge_code: string
        }
        Update: {
          created_at?: string
          id?: string
          trizel_charge_code_id?: string
          updated_at?: string
          vendor_account_id?: string
          vendor_charge_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_charge_code_mappings_trizel_charge_code_id_fkey"
            columns: ["trizel_charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_charge_code_mappings_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_charge_code_mappings_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "vendor_charge_code_mappings_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_charge_code_mappings_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_invitations: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          invitation_message: string | null
          invitation_token: string
          responded_at: string | null
          shipper_account_id: string
          status: string
          updated_at: string | null
          updated_by: string | null
          vendor_account_id: string | null
          vendor_email: string
          vendor_name: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          invitation_message?: string | null
          invitation_token?: string
          responded_at?: string | null
          shipper_account_id: string
          status?: string
          updated_at?: string | null
          updated_by?: string | null
          vendor_account_id?: string | null
          vendor_email: string
          vendor_name?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          invitation_message?: string | null
          invitation_token?: string
          responded_at?: string | null
          shipper_account_id?: string
          status?: string
          updated_at?: string | null
          updated_by?: string | null
          vendor_account_id?: string | null
          vendor_email?: string
          vendor_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_invitations_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_invitations_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "vendor_invitations_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_invitations_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_invitations_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_invitations_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "vendor_invitations_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_invitations_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_relationships: {
        Row: {
          annual_volume: number | null
          billing_accuracy_rate: number | null
          created_at: string
          created_by: string | null
          credit_limit: number | null
          currency_code: string | null
          custom_fields: Json | null
          custom_payment_terms: string | null
          damage_rate: number | null
          id: string
          is_preferred: boolean | null
          linked_lsp_account_id: string | null
          notes: string | null
          on_time_delivery_rate: number | null
          payment_terms: string | null
          performance_score: number | null
          preference_rank: number | null
          primary_contact_email: string | null
          primary_contact_name: string | null
          primary_contact_phone: string | null
          relationship_start_date: string | null
          shipper_account_id: string
          tags: string[] | null
          updated_at: string | null
          updated_by: string | null
          vendor_account_id: string
          vendor_category: string | null
          vendor_code: string | null
          vendor_country_code: string | null
          vendor_data: Json | null
          vendor_name: string
          vendor_status: string
          vendor_tax_id: string | null
          vendor_tax_id_type:
            | Database["public"]["Enums"]["tax_identifier_type"]
            | null
          vendor_tier: string | null
          ytd_spend: number | null
        }
        Insert: {
          annual_volume?: number | null
          billing_accuracy_rate?: number | null
          created_at?: string
          created_by?: string | null
          credit_limit?: number | null
          currency_code?: string | null
          custom_fields?: Json | null
          custom_payment_terms?: string | null
          damage_rate?: number | null
          id?: string
          is_preferred?: boolean | null
          linked_lsp_account_id?: string | null
          notes?: string | null
          on_time_delivery_rate?: number | null
          payment_terms?: string | null
          performance_score?: number | null
          preference_rank?: number | null
          primary_contact_email?: string | null
          primary_contact_name?: string | null
          primary_contact_phone?: string | null
          relationship_start_date?: string | null
          shipper_account_id: string
          tags?: string[] | null
          updated_at?: string | null
          updated_by?: string | null
          vendor_account_id: string
          vendor_category?: string | null
          vendor_code?: string | null
          vendor_country_code?: string | null
          vendor_data?: Json | null
          vendor_name: string
          vendor_status?: string
          vendor_tax_id?: string | null
          vendor_tax_id_type?:
            | Database["public"]["Enums"]["tax_identifier_type"]
            | null
          vendor_tier?: string | null
          ytd_spend?: number | null
        }
        Update: {
          annual_volume?: number | null
          billing_accuracy_rate?: number | null
          created_at?: string
          created_by?: string | null
          credit_limit?: number | null
          currency_code?: string | null
          custom_fields?: Json | null
          custom_payment_terms?: string | null
          damage_rate?: number | null
          id?: string
          is_preferred?: boolean | null
          linked_lsp_account_id?: string | null
          notes?: string | null
          on_time_delivery_rate?: number | null
          payment_terms?: string | null
          performance_score?: number | null
          preference_rank?: number | null
          primary_contact_email?: string | null
          primary_contact_name?: string | null
          primary_contact_phone?: string | null
          relationship_start_date?: string | null
          shipper_account_id?: string
          tags?: string[] | null
          updated_at?: string | null
          updated_by?: string | null
          vendor_account_id?: string
          vendor_category?: string | null
          vendor_code?: string | null
          vendor_country_code?: string | null
          vendor_data?: Json | null
          vendor_name?: string
          vendor_status?: string
          vendor_tax_id?: string | null
          vendor_tax_id_type?:
            | Database["public"]["Enums"]["tax_identifier_type"]
            | null
          vendor_tier?: string | null
          ytd_spend?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_relationships_linked_lsp_account_id_fkey"
            columns: ["linked_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_linked_lsp_account_id_fkey"
            columns: ["linked_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "vendor_relationships_linked_lsp_account_id_fkey"
            columns: ["linked_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_linked_lsp_account_id_fkey"
            columns: ["linked_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "vendor_relationships_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_tolerance_overrides: {
        Row: {
          account_id: string
          created_at: string | null
          created_by: string | null
          id: string
          is_active: boolean | null
          notes: string | null
          tolerance_fixed: number | null
          tolerance_percent: number | null
          tolerance_strategy: string
          updated_at: string | null
          updated_by: string | null
          vendor_account_id: string
        }
        Insert: {
          account_id: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          notes?: string | null
          tolerance_fixed?: number | null
          tolerance_percent?: number | null
          tolerance_strategy?: string
          updated_at?: string | null
          updated_by?: string | null
          vendor_account_id: string
        }
        Update: {
          account_id?: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          notes?: string | null
          tolerance_fixed?: number | null
          tolerance_percent?: number | null
          tolerance_strategy?: string
          updated_at?: string | null
          updated_by?: string | null
          vendor_account_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_tolerance_overrides_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_tolerance_overrides_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "vendor_tolerance_overrides_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_tolerance_overrides_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_tolerance_overrides_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_tolerance_overrides_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "vendor_tolerance_overrides_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_tolerance_overrides_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      weight_breaks: {
        Row: {
          break_name: string
          created_at: string | null
          display_order: number | null
          id: string
          updated_at: string | null
          weight_kg: number | null
        }
        Insert: {
          break_name: string
          created_at?: string | null
          display_order?: number | null
          id?: string
          updated_at?: string | null
          weight_kg?: number | null
        }
        Update: {
          break_name?: string
          created_at?: string | null
          display_order?: number | null
          id?: string
          updated_at?: string | null
          weight_kg?: number | null
        }
        Relationships: []
      }
    }
    Views: {
      account_validation_metrics: {
        Row: {
          account_id: string | null
          average_confidence_score: number | null
          completed_validations: number | null
          has_paid_access: boolean | null
          last_validation_date: string | null
          total_discrepancies_found: number | null
          total_savings_found: number | null
          total_validations: number | null
          validations_with_issues: number | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_validation_results_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validation_results_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoice_validation_results_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_validation_results_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      active_spot_rates: {
        Row: {
          customer_account_id: string | null
          customer_name: string | null
          delivery_location_code: string | null
          id: string | null
          lane_valid_from: string | null
          lane_valid_to: string | null
          origin_location_code: string | null
          original_lane_pair_id: string | null
          port_of_discharge_code: string | null
          port_of_loading_code: string | null
          rate_card_code: string | null
          rate_card_id: string | null
          rate_card_name: string | null
          spot_notes: string | null
          spot_reference: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_card_lane_pairs_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_original_lane_pair_id_fkey"
            columns: ["original_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "active_spot_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_original_lane_pair_id_fkey"
            columns: ["original_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "rate_card_lane_pairs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_original_lane_pair_id_fkey"
            columns: ["original_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "rate_card_lane_pairs_with_access"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_original_lane_pair_id_fkey"
            columns: ["original_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["lane_pair_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
        ]
      }
      billable_lane_pairs_summary: {
        Row: {
          account_id: string | null
          billable_lane_pairs: number | null
          carrier_duplicates: number | null
          rate_card_id: string | null
          rate_card_name: string | null
          total_configured_entries: number | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      charge_templates_with_usage: {
        Row: {
          charge_count: number | null
          container_size_code: string | null
          container_size_id: string | null
          container_size_name: string | null
          container_type_id: string | null
          container_type_name:
            | Database["public"]["Enums"]["container_type"]
            | null
          created_at: string | null
          created_by: string | null
          destination_codes: string[] | null
          destination_country_code: string | null
          destination_country_codes: string[] | null
          destination_location_code: string | null
          id: string | null
          is_active: boolean | null
          linked_count: number | null
          lsp_account_id: string | null
          name: string | null
          origin_codes: string[] | null
          origin_country_code: string | null
          origin_country_codes: string[] | null
          origin_location_code: string | null
          overridden_count: number | null
          pod_code: string | null
          pod_codes: string[] | null
          pol_code: string | null
          pol_codes: string[] | null
          rate_card_count: number | null
          transport_mode: Database["public"]["Enums"]["transport_mode"] | null
          updated_at: string | null
          updated_by: string | null
          usage_count: number | null
        }
        Relationships: [
          {
            foreignKeyName: "charge_templates_container_size_id_fkey"
            columns: ["container_size_id"]
            isOneToOne: false
            referencedRelation: "container_sizes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_templates_container_type_id_fkey"
            columns: ["container_type_id"]
            isOneToOne: false
            referencedRelation: "container_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_templates_destination_country_code_fkey"
            columns: ["destination_country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["country_code"]
          },
          {
            foreignKeyName: "charge_templates_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_templates_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "charge_templates_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_templates_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charge_templates_origin_country_code_fkey"
            columns: ["origin_country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["country_code"]
          },
        ]
      }
      current_usage_view: {
        Row: {
          account_id: string | null
          account_name: string | null
          base_amount: number | null
          billing_cycle_id: string | null
          current_usage: number | null
          limit_value: number | null
          metric_type: Database["public"]["Enums"]["usage_metric_type"] | null
          overage_allowed: boolean | null
          overage_amount: number | null
          overage_rate: number | null
          period_end: string | null
          period_start: string | null
          potential_overage_charge: number | null
          pricing_tier_name: string | null
          total_amount: number | null
        }
        Relationships: []
      }
      customer_rate_cards_list: {
        Row: {
          account_id: string | null
          approval_status: string | null
          approved_at: string | null
          base_currency: string | null
          created_at: string | null
          created_from_template_update: boolean | null
          display_name: string | null
          effective_from: string | null
          effective_to: string | null
          id: string | null
          is_active: boolean | null
          is_latest_version: boolean | null
          lane_pairs_count: number | null
          parent_rate_card_id: string | null
          rate_card_id: string | null
          rate_card_name: string | null
          submitted_at: string | null
          transport_mode_id: string | null
          validity_from: string | null
          validity_to: string | null
          vendor_account_id: string | null
          vendor_name: string | null
          vendor_relationship_id: string | null
          version_number: number | null
          version_type: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_transport_mode_id_fkey"
            columns: ["transport_mode_id"]
            isOneToOne: false
            referencedRelation: "transport_modes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_vendor_relationships"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "vendor_relationships"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_rate_cards_with_vendor: {
        Row: {
          account_id: string | null
          agreement_type: Database["public"]["Enums"]["agreement_type"] | null
          applied_markup_percentage: number | null
          applied_markup_type: string | null
          approval_metadata: Json | null
          approval_notes: string | null
          approval_status: string | null
          approval_type: string | null
          approvals: Json[] | null
          approved_at: string | null
          base_currency: string | null
          carrier_id: string | null
          charge_code_id: string | null
          comments: string | null
          created_at: string | null
          created_by: string | null
          created_from_template_update: boolean | null
          customer_account_name: string | null
          customer_account_slug: string | null
          demurrage_destination_days: number | null
          demurrage_origin_days: number | null
          detention_destination_days: number | null
          detention_origin_days: number | null
          effective_from: string | null
          effective_to: string | null
          forwarder_name: string | null
          has_local_modifications: boolean | null
          id: string | null
          is_active: boolean | null
          is_latest_version: boolean | null
          is_subcontractor_rate: boolean | null
          last_modified: string | null
          parent_rate_card_id: string | null
          rate_card_id: string | null
          rate_card_name: string | null
          rejected_at: string | null
          rejection_reason: string | null
          source_rate_card_id: string | null
          source_subcontractor_id: string | null
          submitted_at: string | null
          supplier_code: string | null
          transit_time_days: number | null
          transport_mode_id: string | null
          updated_by: string | null
          vendor_account_id: string | null
          vendor_account_name: string | null
          vendor_account_type: string | null
          vendor_code: string | null
          vendor_data: Json | null
          vendor_name: string | null
          vendor_relationship_id: string | null
          vendor_relationship_name: string | null
          vendor_status: string | null
          version_notes: string | null
          version_number: number | null
          version_reason: string | null
          versioned_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_carrier_id_fkey"
            columns: ["carrier_id"]
            isOneToOne: false
            referencedRelation: "carriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_rate_card_id_fkey"
            columns: ["source_rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_subcontractor_id_fkey"
            columns: ["source_subcontractor_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_subcontractor_id_fkey"
            columns: ["source_subcontractor_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_source_subcontractor_id_fkey"
            columns: ["source_subcontractor_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_source_subcontractor_id_fkey"
            columns: ["source_subcontractor_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_transport_mode_id_fkey"
            columns: ["transport_mode_id"]
            isOneToOne: false
            referencedRelation: "transport_modes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_vendor_relationships"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "vendor_relationships"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_summary_view: {
        Row: {
          account_id: string | null
          awb_number: string | null
          bol_date: string | null
          bol_number: string | null
          booking_date: string | null
          carrier_id: string | null
          carrier_name: string | null
          created_at: string | null
          created_by: string | null
          currency_code: string | null
          currency_description: string | null
          currency_id: string | null
          discrepancy_amount: number | null
          due_date: string | null
          email_received_at: string | null
          email_sender: string | null
          email_subject: string | null
          extracted_data: Json | null
          file_name: string | null
          file_path: string | null
          file_size: number | null
          file_type: string | null
          id: string | null
          invoice_date: string | null
          invoice_number: string | null
          last_modified: string | null
          organization_id: string | null
          organization_name: string | null
          processing_notes: string | null
          received_date: string | null
          status: Database["public"]["Enums"]["invoice_status"] | null
          total_amount: number | null
          total_discrepancies: number | null
          updated_by: string | null
          validation_status: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_carrier_id_fkey"
            columns: ["carrier_id"]
            isOneToOne: false
            referencedRelation: "carriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_currency_id_fkey"
            columns: ["currency_id"]
            isOneToOne: false
            referencedRelation: "currencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices_with_validation: {
        Row: {
          account_id: string | null
          approval_comments: string | null
          approval_status: string | null
          approved_at: string | null
          approved_by: string | null
          awb_number: string | null
          bol_date: string | null
          bol_number: string | null
          booking_date: string | null
          carrier_id: string | null
          created_at: string | null
          created_by: string | null
          currency_id: string | null
          due_date: string | null
          email_received_at: string | null
          email_sender: string | null
          email_subject: string | null
          extracted_data: Json | null
          file_name: string | null
          file_path: string | null
          file_size: number | null
          file_type: string | null
          id: string | null
          invoice_date: string | null
          invoice_number: string | null
          last_modified: string | null
          organization_id: string | null
          overall_confidence_score: number | null
          processing_notes: string | null
          received_date: string | null
          shipper_account_id: string | null
          status: Database["public"]["Enums"]["invoice_status"] | null
          total_amount: number | null
          total_discrepancies: number | null
          total_savings_amount: number | null
          updated_at: string | null
          updated_by: string | null
          validation_completed_at: string | null
          validation_status: string | null
          vendor_account_id: string | null
          vendor_code: string | null
          vendor_name: string | null
          vendor_relationship_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_carrier_id_fkey"
            columns: ["carrier_id"]
            isOneToOne: false
            referencedRelation: "carriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_currency_id_fkey"
            columns: ["currency_id"]
            isOneToOne: false
            referencedRelation: "currencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoices_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      lsp_all_customers_view: {
        Row: {
          account_name: string | null
          active_rate_cards_count: number | null
          created_at: string | null
          customer_account_id: string | null
          customer_category: string | null
          customer_code: string | null
          customer_email: string | null
          customer_name: string | null
          customer_picture_url: string | null
          customer_status: string | null
          customer_tier: string | null
          id: string | null
          last_modified: string | null
          lsp_account_id: string | null
          notes: string | null
          primary_contact_email: string | null
          primary_contact_name: string | null
          primary_contact_phone: string | null
          relationship_id: string | null
          source_type: string | null
        }
        Relationships: []
      }
      lsp_customers_view: {
        Row: {
          account_email: string | null
          account_name: string | null
          account_picture_url: string | null
          account_slug: string | null
          account_type: string | null
          active_rate_cards_count: number | null
          created_at: string | null
          customer_account_id: string | null
          customer_category: string | null
          customer_code: string | null
          customer_data: Json | null
          customer_name: string | null
          customer_status: string | null
          customer_tier: string | null
          id: string | null
          lsp_account_id: string | null
          primary_contact_email: string | null
          primary_contact_name: string | null
          primary_contact_phone: string | null
          updated_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_relationships_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_relationships_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "customer_relationships_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_relationships_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_relationships_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_relationships_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "customer_relationships_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_relationships_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      lsp_partners_view: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string | null
          markup_percentage: number | null
          markup_type: string | null
          on_time_delivery_rate: number | null
          partner_code: string | null
          partner_email: string | null
          partner_freight_modes: string[] | null
          partner_legal_name: string | null
          partner_name: string | null
          partner_picture_url: string | null
          partner_regions: Json | null
          partner_service_types: string[] | null
          partner_slug: string | null
          partner_tax_id: string | null
          partner_user_id: string | null
          partner_website: string | null
          payment_terms: string | null
          performance_score: number | null
          primary_contact_email: string | null
          primary_contact_name: string | null
          primary_contact_phone: string | null
          primary_lsp_account_id: string | null
          quality_rating: number | null
          relationship_data: Json | null
          status: string | null
          updated_at: string | null
          updated_by: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "partner_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      lsp_profiles_decrypted: {
        Row: {
          account_id: string | null
          banking_details: Json | null
          banking_details_decrypted: Json | null
          certifications: Json | null
          company_size: string | null
          created_at: string | null
          created_by: string | null
          date_established: string | null
          freight_modes: string[] | null
          id: string | null
          insurance_coverage: Json | null
          last_modified: string | null
          legal_name: string | null
          onboarding_completed_at: string | null
          onboarding_step: string | null
          payment_terms: string | null
          preferred_currency: string | null
          primary_ports: string[] | null
          profile_complete: boolean | null
          regions_covered: Json | null
          service_types: string[] | null
          special_capabilities: string[] | null
          tax_id: string | null
          trading_name: string | null
          updated_by: string | null
          verification_notes: string | null
          verification_status: string | null
          verified_at: string | null
          verified_by: string | null
          website_url: string | null
        }
        Insert: {
          account_id?: string | null
          banking_details?: Json | null
          banking_details_decrypted?: never
          certifications?: Json | null
          company_size?: string | null
          created_at?: string | null
          created_by?: string | null
          date_established?: string | null
          freight_modes?: string[] | null
          id?: string | null
          insurance_coverage?: Json | null
          last_modified?: string | null
          legal_name?: string | null
          onboarding_completed_at?: string | null
          onboarding_step?: string | null
          payment_terms?: string | null
          preferred_currency?: string | null
          primary_ports?: string[] | null
          profile_complete?: boolean | null
          regions_covered?: Json | null
          service_types?: string[] | null
          special_capabilities?: string[] | null
          tax_id?: string | null
          trading_name?: string | null
          updated_by?: string | null
          verification_notes?: string | null
          verification_status?: string | null
          verified_at?: string | null
          verified_by?: string | null
          website_url?: string | null
        }
        Update: {
          account_id?: string | null
          banking_details?: Json | null
          banking_details_decrypted?: never
          certifications?: Json | null
          company_size?: string | null
          created_at?: string | null
          created_by?: string | null
          date_established?: string | null
          freight_modes?: string[] | null
          id?: string | null
          insurance_coverage?: Json | null
          last_modified?: string | null
          legal_name?: string | null
          onboarding_completed_at?: string | null
          onboarding_step?: string | null
          payment_terms?: string | null
          preferred_currency?: string | null
          primary_ports?: string[] | null
          profile_complete?: boolean | null
          regions_covered?: Json | null
          service_types?: string[] | null
          special_capabilities?: string[] | null
          tax_id?: string | null
          trading_name?: string | null
          updated_by?: string | null
          verification_notes?: string | null
          verification_status?: string | null
          verified_at?: string | null
          verified_by?: string | null
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lsp_profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "lsp_profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_profiles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      lsp_subcontractors_view: {
        Row: {
          created_at: string | null
          id: string | null
          markup_percentage: number | null
          markup_type: string | null
          on_time_delivery_rate: number | null
          payment_terms: string | null
          performance_score: number | null
          primary_contact_email: string | null
          primary_contact_name: string | null
          primary_contact_phone: string | null
          primary_lsp_account_id: string | null
          primary_lsp_name: string | null
          primary_lsp_picture_url: string | null
          primary_lsp_slug: string | null
          quality_rating: number | null
          relationship_data: Json | null
          status: string | null
          subcontractor_account_id: string | null
          subcontractor_code: string | null
          subcontractor_email: string | null
          subcontractor_freight_modes: string[] | null
          subcontractor_legal_name: string | null
          subcontractor_name: string | null
          subcontractor_picture_url: string | null
          subcontractor_regions: Json | null
          subcontractor_service_types: string[] | null
          subcontractor_slug: string | null
          subcontractor_tax_id: string | null
          subcontractor_website: string | null
          updated_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      lsp_vendor_relationships: {
        Row: {
          lsp_account_id: string | null
          shipper_account_id: string | null
          shipper_id: string | null
          shipper_name: string | null
          shipper_slug: string | null
          vendor_account_id: string | null
          vendor_code: string | null
          vendor_name: string | null
          vendor_relationship_id: string | null
          vendor_status: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lsp_vendors_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_vendors_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "lsp_vendors_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_vendors_lsp_account_id_fkey"
            columns: ["lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_vendors_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_vendors_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "lsp_vendors_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lsp_vendors_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      pending_rate_card_approvals: {
        Row: {
          account_id: string | null
          account_slug: string | null
          approval_role: string | null
          approval_sequence: number | null
          approval_token: string | null
          approver_email: string | null
          approver_name: string | null
          base_currency: string | null
          created_at: string | null
          effective_from: string | null
          effective_to: string | null
          id: string | null
          is_final_approver: boolean | null
          partner_relationship_id: string | null
          rate_card_id: string | null
          rate_card_name: string | null
          rate_card_type: string | null
          vendor_account_details: Json | null
          vendor_account_id: string | null
          vendor_name: string | null
          vendor_relationship_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_approvals_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_partner_relationship_id_fkey"
            columns: ["partner_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_partners_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_partner_relationship_id_fkey"
            columns: ["partner_relationship_id"]
            isOneToOne: false
            referencedRelation: "partner_relationships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_vendor_relationships"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "vendor_relationships"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_tier_limits_view: {
        Row: {
          account_type: string | null
          description: string | null
          display_name: string | null
          has_overage_pricing: boolean | null
          icon_name: string | null
          limit_key: string | null
          limit_value: number | null
          pricing_tier_id: string | null
          tier_name: string | null
          unit_name: string | null
        }
        Relationships: []
      }
      rate_card_lane_pairs_with_access: {
        Row: {
          account_id: string | null
          agreement_type: string | null
          carrier_id: string | null
          container_size_id: string | null
          container_type_id: string | null
          created_at: string | null
          created_by: string | null
          customer_account_id: string | null
          cutoff_time: string | null
          delivery_location_code: string | null
          demurrage_destination_days: number | null
          demurrage_origin_days: number | null
          detention_destination_days: number | null
          detention_origin_days: number | null
          direct_or_transhipment: string | null
          effective_from: string | null
          effective_to: string | null
          forwarder_name: string | null
          frequency: string | null
          id: string | null
          incoterms_id: string | null
          is_active: boolean | null
          lane_type: string | null
          lane_valid_from: string | null
          lane_valid_to: string | null
          notes: string | null
          origin_location_code: string | null
          original_lane_pair_id: string | null
          port_of_discharge_code: string | null
          port_of_loading_code: string | null
          rate_card_customer_id: string | null
          rate_card_id: string | null
          rate_card_vendor_id: string | null
          service_scope: Database["public"]["Enums"]["service_scope"] | null
          service_type_id: string | null
          spot_notes: string | null
          spot_reference: string | null
          supplier_code: string | null
          transit_time_days: number | null
          transport_mode_id: string | null
          updated_at: string | null
          updated_by: string | null
          yearly_volume: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_card_lane_pairs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_carrier_id_fkey"
            columns: ["carrier_id"]
            isOneToOne: false
            referencedRelation: "carriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_container_size_id_fkey"
            columns: ["container_size_id"]
            isOneToOne: false
            referencedRelation: "container_sizes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_container_type_id_fkey"
            columns: ["container_type_id"]
            isOneToOne: false
            referencedRelation: "container_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_customer_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_incoterms_id_fkey"
            columns: ["incoterms_id"]
            isOneToOne: false
            referencedRelation: "inco_terms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_original_lane_pair_id_fkey"
            columns: ["original_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "active_spot_rates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_original_lane_pair_id_fkey"
            columns: ["original_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "rate_card_lane_pairs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_original_lane_pair_id_fkey"
            columns: ["original_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "rate_card_lane_pairs_with_access"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_original_lane_pair_id_fkey"
            columns: ["original_lane_pair_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["lane_pair_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_rate_card_id_fkey"
            columns: ["rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_service_type_id_fkey"
            columns: ["service_type_id"]
            isOneToOne: false
            referencedRelation: "service_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_transport_mode_id_fkey"
            columns: ["transport_mode_id"]
            isOneToOne: false
            referencedRelation: "transport_modes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["rate_card_customer_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["rate_card_customer_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["rate_card_customer_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["rate_card_customer_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["rate_card_vendor_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["rate_card_vendor_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["rate_card_vendor_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["rate_card_vendor_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_card_ownership_monitor: {
        Row: {
          approval_status: string | null
          card_type: string | null
          id: string | null
          lane_pair_count: number | null
          lane_pair_owner: string | null
          rate_card_id: string | null
          rate_card_name: string | null
          rate_card_owner: string | null
          same_owner: boolean | null
          version_number: number | null
        }
        Relationships: []
      }
      rate_card_version_history: {
        Row: {
          approval_status: string | null
          created_at: string | null
          created_by: string | null
          created_by_email: string | null
          effective_from: string | null
          effective_to: string | null
          id: string | null
          is_latest_version: boolean | null
          original_rate_card_name: string | null
          parent_rate_card_id: string | null
          rate_card_id: string | null
          rate_card_name: string | null
          vendor_name: string | null
          version_notes: string | null
          version_number: number | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_card_version_status: {
        Row: {
          approval_status: string | null
          approved_at: string | null
          created_at: string | null
          id: string | null
          is_active: boolean | null
          is_latest_version: boolean | null
          parent_rate_card_id: string | null
          rate_card_group: string | null
          rate_card_id: string | null
          rate_card_name: string | null
          status_description: string | null
          version_number: number | null
          version_rank: number | null
          version_type: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
        ]
      }
      shipper_lsp_connections: {
        Row: {
          connection_type: string | null
          created_at: string | null
          is_active: boolean | null
          lsp_email: string | null
          lsp_id: string | null
          lsp_name: string | null
          lsp_picture_url: string | null
          relationship_id: string | null
          shipper_id: string | null
        }
        Relationships: []
      }
      subcontractor_charge_markups_view: {
        Row: {
          charge_category: string | null
          charge_code: number | null
          charge_code_id: string | null
          charge_description: string | null
          charge_name: string | null
          charge_segment: string | null
          conditions: Json | null
          created_at: string | null
          effective_from: string | null
          effective_to: string | null
          fixed_markup_amount: number | null
          id: string | null
          is_active: boolean | null
          markup_percentage: number | null
          markup_type: string | null
          maximum_markup_amount: number | null
          minimum_markup_amount: number | null
          primary_lsp_account_id: string | null
          primary_lsp_name: string | null
          primary_lsp_slug: string | null
          priority: number | null
          relationship_status: string | null
          subcontractor_account_id: string | null
          subcontractor_code: string | null
          subcontractor_name: string | null
          subcontractor_relationship_id: string | null
          subcontractor_slug: string | null
          updated_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subcontractor_charge_code_mar_subcontractor_relationship_i_fkey"
            columns: ["subcontractor_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_subcontractors_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_charge_code_mar_subcontractor_relationship_i_fkey"
            columns: ["subcontractor_relationship_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["relationship_id"]
          },
          {
            foreignKeyName: "subcontractor_charge_code_mar_subcontractor_relationship_i_fkey"
            columns: ["subcontractor_relationship_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_relationships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_charge_code_markups_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      subcontractor_rate_cards_aggregated: {
        Row: {
          apply_per_container: boolean | null
          base_currency: string | null
          carrier_id: string | null
          charge_code_id: string | null
          charge_currency: string | null
          charge_id: string | null
          charge_segment: string | null
          container_size_id: string | null
          container_type_id: string | null
          delivery_location_code: string | null
          demurrage_destination_days: number | null
          demurrage_origin_days: number | null
          detention_destination_days: number | null
          detention_origin_days: number | null
          effective_fixed_markup_amount: number | null
          effective_from: string | null
          effective_to: string | null
          is_mandatory: boolean | null
          lane_pair_id: string | null
          marked_up_amount: number | null
          markup_percentage: number | null
          markup_type: string | null
          maximum_charge: number | null
          maximum_markup_amount: number | null
          minimum_charge: number | null
          minimum_markup_amount: number | null
          origin_location_code: string | null
          original_amount: number | null
          port_of_discharge_code: string | null
          port_of_loading_code: string | null
          primary_lsp_account_id: string | null
          rate_card_name: string | null
          relationship_id: string | null
          service_scope: Database["public"]["Enums"]["service_scope"] | null
          service_type_id: string | null
          sort_order: number | null
          source_rate_card_code: string | null
          source_rate_card_id: string | null
          subcontractor_account_id: string | null
          subcontractor_name: string | null
          subcontractor_slug: string | null
          transit_time_days: number | null
          transport_mode_id: string | null
          unit_of_measurement_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_card_charges_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_carrier_id_fkey"
            columns: ["carrier_id"]
            isOneToOne: false
            referencedRelation: "carriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_container_size_id_fkey"
            columns: ["container_size_id"]
            isOneToOne: false
            referencedRelation: "container_sizes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_container_type_id_fkey"
            columns: ["container_type_id"]
            isOneToOne: false
            referencedRelation: "container_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_service_type_id_fkey"
            columns: ["service_type_id"]
            isOneToOne: false
            referencedRelation: "service_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_card_lane_pairs_transport_mode_id_fkey"
            columns: ["transport_mode_id"]
            isOneToOne: false
            referencedRelation: "transport_modes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_primary_lsp_account_id_fkey"
            columns: ["primary_lsp_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subcontractor_relationships_subcontractor_account_id_fkey"
            columns: ["subcontractor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_requests_with_details: {
        Row: {
          account_id: string | null
          activated_at: string | null
          activated_by: string | null
          annual_price: number | null
          created_at: string | null
          id: string | null
          metadata: Json | null
          monthly_price: number | null
          plan_interval: string | null
          pricing_tier_account_type: string | null
          pricing_tier_display_name: string | null
          pricing_tier_id: string | null
          pricing_tier_name: string | null
          requested_at: string | null
          requested_by: string | null
          requester_email: string | null
          requester_name: string | null
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          reviewer_email: string | null
          reviewer_name: string | null
          status: string | null
          subscription_id: string | null
          updated_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscription_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "subscription_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_requests_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscription_requests_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tier_limits_view"
            referencedColumns: ["pricing_tier_id"]
          },
          {
            foreignKeyName: "subscription_requests_pricing_tier_id_fkey"
            columns: ["pricing_tier_id"]
            isOneToOne: false
            referencedRelation: "pricing_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      unified_rate_cards_view: {
        Row: {
          approval_status: string | null
          base_currency: string | null
          can_manage: boolean | null
          card_origin: string | null
          created_at: string | null
          customer_account_id: string | null
          customer_name: string | null
          customer_slug: string | null
          customer_type: string | null
          effective_from: string | null
          effective_to: string | null
          forwarder_name: string | null
          id: string | null
          is_active: boolean | null
          is_latest_version: boolean | null
          rate_card_id: string | null
          rate_card_name: string | null
          supplier_code: string | null
          updated_at: string | null
          vendor_account_id: string | null
          vendor_name: string | null
          vendor_relationship_id: string | null
          version_number: number | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["customer_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_vendor_relationships"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "vendor_relationships"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_realtime_dashboard: {
        Row: {
          account_id: string | null
          account_name: string | null
          event_count: number | null
          hour: string | null
          last_event: string | null
          metric_type: Database["public"]["Enums"]["usage_metric_type"] | null
          total_quantity: number | null
        }
        Relationships: [
          {
            foreignKeyName: "usage_realtime_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_realtime_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "usage_realtime_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usage_realtime_events_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_summary_view: {
        Row: {
          account_id: string | null
          current_usage: number | null
          estimated_charge: number | null
          metric_type: string | null
          overage_allowed: boolean | null
          overage_rate: number | null
          percentage_used: number | null
          status: string | null
          tier_name: string | null
          usage_limit: number | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_cycles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_cycles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "billing_cycles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_cycles_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      user_account_workspace: {
        Row: {
          id: string | null
          name: string | null
          picture_url: string | null
          subscription_status:
            | Database["public"]["Enums"]["subscription_status"]
            | null
        }
        Relationships: []
      }
      user_accounts: {
        Row: {
          id: string | null
          name: string | null
          picture_url: string | null
          role: string | null
          slug: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accounts_memberships_account_role_fkey"
            columns: ["role"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["name"]
          },
        ]
      }
      validation_dashboard: {
        Row: {
          account_id: string | null
          failed_validations: number | null
          invoices_with_discrepancies: number | null
          total_invoices: number | null
          total_potential_savings: number | null
          validated_invoices: number | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_rate_cards_view: {
        Row: {
          account_id: string | null
          agreement_type: Database["public"]["Enums"]["agreement_type"] | null
          approval_metadata: Json | null
          approval_status: string | null
          approval_type: string | null
          approved_at: string | null
          base_currency: string | null
          carrier_id: string | null
          charge_code_id: string | null
          comments: string | null
          created_at: string | null
          created_by: string | null
          demurrage_destination_days: number | null
          demurrage_origin_days: number | null
          detention_destination_days: number | null
          detention_origin_days: number | null
          effective_from: string | null
          effective_to: string | null
          forwarder_name: string | null
          id: string | null
          is_active: boolean | null
          is_latest_version: boolean | null
          last_modified: string | null
          parent_rate_card_id: string | null
          rate_card_id: string | null
          rate_card_name: string | null
          rejected_at: string | null
          rejection_reason: string | null
          relationship_vendor_code: string | null
          relationship_vendor_name: string | null
          shipper_account_id: string | null
          shipper_name: string | null
          shipper_slug: string | null
          submitted_at: string | null
          supplier_code: string | null
          transit_time_days: number | null
          transport_mode_id: string | null
          updated_by: string | null
          vendor_account_id: string | null
          vendor_data: Json | null
          vendor_name: string | null
          vendor_relationship_id: string | null
          version_notes: string | null
          version_number: number | null
          version_reason: string | null
          versioned_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_carrier_id_fkey"
            columns: ["carrier_id"]
            isOneToOne: false
            referencedRelation: "carriers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_charge_code_id_fkey"
            columns: ["charge_code_id"]
            isOneToOne: false
            referencedRelation: "charge_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "billable_lane_pairs_summary"
            referencedColumns: ["rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_list"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "customer_rate_cards_with_vendor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_ownership_monitor"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_card_version_status"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "rate_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "subcontractor_rate_cards_aggregated"
            referencedColumns: ["source_rate_card_id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "unified_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_parent_rate_card_id_fkey"
            columns: ["parent_rate_card_id"]
            isOneToOne: false
            referencedRelation: "vendor_rate_cards_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_transport_mode_id_fkey"
            columns: ["transport_mode_id"]
            isOneToOne: false
            referencedRelation: "transport_modes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_account_id_fkey"
            columns: ["vendor_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "invoices_with_validation"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "lsp_vendor_relationships"
            referencedColumns: ["vendor_relationship_id"]
          },
          {
            foreignKeyName: "rate_cards_vendor_relationship_id_fkey"
            columns: ["vendor_relationship_id"]
            isOneToOne: false
            referencedRelation: "vendor_relationships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "current_usage_view"
            referencedColumns: ["account_id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_account_workspace"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_relationships_shipper_account_id_fkey"
            columns: ["shipper_account_id"]
            isOneToOne: false
            referencedRelation: "user_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_invitation: {
        Args: { token: string; user_id: string }
        Returns: string
      }
      accept_partner_invitation: {
        Args: { p_invitation_token: string }
        Returns: Json
      }
      accept_received_customer_invitation: {
        Args: { p_accepting_account_id: string; p_invitation_id: string }
        Returns: Json
      }
      accept_received_vendor_invitation: {
        Args: { p_accepting_account_id: string; p_invitation_id: string }
        Returns: Json
      }
      accept_subcontractor_invitation: {
        Args: { p_invitation_token: string }
        Returns: Json
      }
      accept_vendor_invitation: {
        Args: { p_invitation_token: string; p_vendor_account_id: string }
        Returns: Json
      }
      accounts_with_any_permission: {
        Args: { p_permissions: string[] }
        Returns: string[]
      }
      add_invitations_to_account: {
        Args: {
          account_slug: string
          invitations: Database["public"]["CompositeTypes"]["invitation"][]
          invited_by: string
        }
        Returns: Database["public"]["Tables"]["invitations"]["Row"][]
      }
      admin_import_unlocode_file: {
        Args: { file_content: string; user_id: string }
        Returns: Json
      }
      aggregate_ai_token_usage: {
        Args: {
          p_account_id: string
          p_period_end: string
          p_period_start: string
          p_provider?: Database["public"]["Enums"]["ai_provider"]
        }
        Returns: undefined
      }
      apply_template_to_draft_rate_card: {
        Args: {
          p_rate_card_id: string
          p_template_id: string
          p_user_id: string
        }
        Returns: Json
      }
      approve_invoice: {
        Args: {
          p_comments?: string
          p_ignore_discrepancies?: boolean
          p_invoice_id: string
        }
        Returns: Json
      }
      approve_invoice_via_token: {
        Args: { p_action: string; p_comments?: string; p_token: string }
        Returns: Json
      }
      approve_pending_carrier: {
        Args: { p_carrier_id: string }
        Returns: undefined
      }
      assign_partner_rate_card_to_customer: {
        Args: {
          p_assigned_by?: string
          p_customer_account_id: string
          p_lsp_account_id: string
          p_rate_card_id: string
        }
        Returns: Json
      }
      assign_rate_card_to_customers: {
        Args: { p_customer_account_ids: string[]; p_rate_card_id: string }
        Returns: Json
      }
      backfill_link_template_charges: {
        Args: { p_charge_ids?: string[]; p_template_id: string }
        Returns: Json
      }
      build_unlocode: {
        Args: { country: string; location: string }
        Returns: string
      }
      calculate_billing: {
        Args: {
          p_account_id: string
          p_period_end: string
          p_period_start: string
        }
        Returns: {
          base_amount: number
          overage_amount: number
          total_amount: number
          usage_details: Json
        }[]
      }
      calculate_lane_pair_allowance: {
        Args: { p_account_id: string }
        Returns: number
      }
      calculate_lane_pair_overage: {
        Args: { p_account_id: string; p_overage_rate?: number }
        Returns: Json
      }
      calculate_lane_pair_summary: {
        Args: { p_lane_pair_id: string }
        Returns: string
      }
      calculate_rate_card_summary: {
        Args: {
          p_container_size_id?: string
          p_container_type_id?: string
          p_lane_pair_id?: string
          p_rate_card_id: string
        }
        Returns: string
      }
      calculate_shipper_profile_completion: {
        Args: { profile_id: string }
        Returns: number
      }
      calculate_storage_usage: {
        Args: { p_account_id: string }
        Returns: number
      }
      calculate_subcontractor_markup_amount: {
        Args: {
          p_fixed_markup_amount?: number
          p_markup_percentage: number
          p_markup_type: string
          p_maximum_markup_amount?: number
          p_minimum_markup_amount?: number
          p_original_amount: number
        }
        Returns: number
      }
      calculate_tiered_charge: {
        Args: {
          p_metric: Database["public"]["Enums"]["usage_metrics"]
          p_pricing_tier_id: string
          p_usage_amount: number
        }
        Returns: number
      }
      calculate_vendor_performance: {
        Args: { p_vendor_relationship_id: string }
        Returns: Json
      }
      can_action_account_member: {
        Args: { target_team_account_id: string; target_user_id: string }
        Returns: boolean
      }
      can_approve_invoices: {
        Args: { target_account_id: string }
        Returns: boolean
      }
      can_create_team_accounts: { Args: never; Returns: boolean }
      can_export_reports: {
        Args: { target_account_id: string }
        Returns: boolean
      }
      can_manage_invoices: {
        Args: { target_account_id: string }
        Returns: boolean
      }
      can_manage_purchase_orders: {
        Args: { target_account_id: string }
        Returns: boolean
      }
      can_manage_rate_cards: {
        Args: { target_account_id: string }
        Returns: boolean
      }
      can_manage_shipments: {
        Args: { target_account_id: string }
        Returns: boolean
      }
      can_view_customer_details: {
        Args: { p_customer_id: string; p_lsp_account_id: string }
        Returns: boolean
      }
      can_view_purchase_orders: {
        Args: { target_account_id: string }
        Returns: boolean
      }
      can_view_shipments: {
        Args: { target_account_id: string }
        Returns: boolean
      }
      cancel_approval_request: {
        Args: { p_approval_id: string; p_user_id: string }
        Returns: boolean
      }
      cancel_customer_invitation: {
        Args: { p_invitation_id: string }
        Returns: boolean
      }
      cancel_invoice_approval: {
        Args: { p_invoice_id: string; p_reason?: string }
        Returns: Json
      }
      check_approval_blocking_with_tasks: {
        Args: { p_invoice_id: string; p_user_id?: string }
        Returns: {
          blocked: boolean
          can_override: boolean
          open_task_count: number
          reasons: string[]
        }[]
      }
      check_invoice_can_be_validated: {
        Args: { p_invoice_id: string }
        Returns: boolean
      }
      check_rate_card_ownership_consistency: {
        Args: never
        Returns: {
          lane_pair_owner: string
          ownership_correct: boolean
          rate_card_id: string
          rate_card_name: string
          rate_card_owner: string
          version_number: number
        }[]
      }
      check_subscription_access: {
        Args: { target_account_id: string }
        Returns: {
          has_access: boolean
          message: string
          subscription_status: string
        }[]
      }
      check_usage_alerts: {
        Args: {
          p_account_id: string
          p_metric_type: Database["public"]["Enums"]["usage_metric_type"]
        }
        Returns: undefined
      }
      check_vendor_relationships: {
        Args: { p_account_id: string }
        Returns: Json
      }
      claim_business_account_ownership: {
        Args: { p_invite_token: string }
        Returns: Json
      }
      cleanup_old_realtime_events: { Args: never; Returns: undefined }
      cleanup_old_validation_results: {
        Args: { p_invoice_id: string }
        Returns: undefined
      }
      compare_template_charges: {
        Args: { p_parent_template_id: string; p_template_id: string }
        Returns: {
          charge_code: string
          charge_code_id: string
          parent_amount: number
          parent_currency: string
          status: string
          template_amount: number
          template_currency: string
        }[]
      }
      confirm_po_upload_one: {
        Args: {
          p_account_id: string
          p_line_items: Json
          p_po: Json
          p_user_id: string
        }
        Returns: {
          po_id: string
          was_insert: boolean
        }[]
      }
      convert_uom_value: {
        Args: {
          p_from_uom_code: string
          p_to_uom_code: string
          p_value: number
        }
        Returns: number
      }
      copy_vendor_to_customer_relationships: {
        Args: { p_lsp_account_id: string; p_personal_account_id: string }
        Returns: undefined
      }
      create_account_for_business: {
        Args: {
          p_account_name: string
          p_account_type: string
          p_primary_contact_email: string
          p_primary_contact_name?: string
        }
        Returns: Json
      }
      create_approval_request: {
        Args: {
          p_account_id: string
          p_approval_context: Json
          p_approval_type: string
          p_approver_emails: string[]
          p_invoice_id: string
          p_message?: string
        }
        Returns: {
          account_id: string
          approval_context: Json
          approval_type: string
          approver_email: string
          approver_name: string | null
          approver_user_id: string | null
          created_at: string
          id: string
          invoice_id: string
          is_team_member: boolean
          magic_token: string | null
          message: string | null
          requested_at: string
          requested_by: string | null
          responded_at: string | null
          response_notes: string | null
          status: string | null
          token_expires_at: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "invoice_approval_requests"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      create_billing_cycle_for_subscription: {
        Args: {
          p_account_id: string
          p_interval: string
          p_pricing_tier_id: string
          p_subscription_id: string
        }
        Returns: string
      }
      create_invitation: {
        Args: { account_id: string; email: string; role: string }
        Returns: {
          account_id: string
          created_at: string
          email: string
          expires_at: string
          id: number
          invitation_type: string | null
          invite_token: string
          invited_by: string
          metadata: Json | null
          role: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "invitations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_lane_pair_version: {
        Args: {
          p_new_effective_from: string
          p_new_effective_to?: string
          p_original_lane_pair_id: string
        }
        Returns: string
      }
      create_lsp_account:
        | {
            Args: { account_email: string; account_name: string }
            Returns: {
              account_type: string
              base_currency: string | null
              created_at: string | null
              created_by: string | null
              email: string | null
              id: string
              is_personal_account: boolean
              name: string
              picture_url: string | null
              primary_owner_user_id: string
              public_data: Json
              settings: Json | null
              slug: string | null
              task_escalation_days: number | null
              updated_at: string | null
              updated_by: string | null
            }
            SetofOptions: {
              from: "*"
              to: "accounts"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: { p_lsp_details?: Json; p_vendor_account_id: string }
            Returns: Json
          }
      create_next_billing_cycle: {
        Args: { p_account_id: string; p_subscription_id: string }
        Returns: string
      }
      create_nonce: {
        Args: {
          p_expires_in_seconds?: number
          p_metadata?: Json
          p_purpose?: string
          p_revoke_previous?: boolean
          p_scopes?: string[]
          p_user_id?: string
        }
        Returns: Json
      }
      create_partner_invoice: {
        Args: { p_parent_invoice_id: string; p_partner_relationship_id: string }
        Returns: string
      }
      create_partner_notification: {
        Args: {
          p_lsp_account_id: string
          p_message: string
          p_metadata?: Json
          p_notification_type: string
          p_partner_user_id: string
          p_rate_card_id?: string
        }
        Returns: string
      }
      create_rate_card_version: {
        Args: { p_rate_card_id: string; p_reason?: string }
        Returns: Json
      }
      create_rate_card_version_from_template_update: {
        Args: { p_rate_card_id: string; p_template_id: string }
        Returns: Json
      }
      create_sample_invoice_data: {
        Args: { target_account_id: string }
        Returns: undefined
      }
      create_subcontractor_invoice: {
        Args: {
          p_parent_invoice_id: string
          p_subcontractor_relationship_id: string
        }
        Returns: string
      }
      create_super_admin_user: {
        Args: { admin_email: string }
        Returns: undefined
      }
      create_team_account:
        | {
            Args: { account_name: string; account_type?: string }
            Returns: {
              account_type: string
              base_currency: string | null
              created_at: string | null
              created_by: string | null
              email: string | null
              id: string
              is_personal_account: boolean
              name: string
              picture_url: string | null
              primary_owner_user_id: string
              public_data: Json
              settings: Json | null
              slug: string | null
              task_escalation_days: number | null
              updated_at: string | null
              updated_by: string | null
            }
            SetofOptions: {
              from: "*"
              to: "accounts"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: {
              account_name: string
              account_slug?: string
              user_id: string
            }
            Returns: {
              account_type: string
              base_currency: string | null
              created_at: string | null
              created_by: string | null
              email: string | null
              id: string
              is_personal_account: boolean
              name: string
              picture_url: string | null
              primary_owner_user_id: string
              public_data: Json
              settings: Json | null
              slug: string | null
              task_escalation_days: number | null
              updated_at: string | null
              updated_by: string | null
            }
            SetofOptions: {
              from: "*"
              to: "accounts"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      create_team_account_simple: {
        Args: { account_name: string }
        Returns: string
      }
      create_template_version: {
        Args: { p_change_summary?: string; p_template_id: string }
        Returns: string
      }
      deactivate_other_rate_card_versions: {
        Args: {
          p_active_version_id: string
          p_original_id: string
          p_parent_id: string
        }
        Returns: undefined
      }
      decline_received_invitation: {
        Args: { p_invitation_id: string; p_invitation_type: string }
        Returns: Json
      }
      decrypt_ai_provider_api_key: {
        Args: { p_account_id: string; p_encrypted_data: Json }
        Returns: string
      }
      delete_rate_card_cascade: {
        Args: { p_account_id: string; p_rate_card_id: string }
        Returns: undefined
      }
      detect_lsp_account_for_user: {
        Args: { p_user_id: string }
        Returns: string
      }
      dispute_invoice: {
        Args: { dispute_reason: string; target_invoice_id: string }
        Returns: boolean
      }
      encrypt_ai_provider_api_key: {
        Args: { p_account_id: string; p_api_key: string }
        Returns: Json
      }
      encrypt_banking_details: {
        Args: { p_account_id: string; p_data: Json }
        Returns: Json
      }
      ensure_billing_cycle: {
        Args: { p_account_id: string; p_date?: string }
        Returns: string
      }
      ensure_default_task_categories: {
        Args: { p_account_id: string }
        Returns: undefined
      }
      expire_old_customer_invitations: { Args: never; Returns: undefined }
      finalize_billing_cycle: {
        Args: { p_account_id: string; p_period_end?: string }
        Returns: string
      }
      finalize_monthly_billing_cycles: { Args: never; Returns: undefined }
      find_applicable_rate_card_lane: {
        Args: {
          p_carrier_id: string
          p_container_size_id: string
          p_container_type_id: string
          p_delivery_code: string
          p_invoice_date: string
          p_invoice_id: string
          p_origin_code: string
          p_pod_code: string
          p_pol_code: string
          p_service_type_id: string
          p_transport_mode_id: string
          p_vendor_account_id: string
        }
        Returns: {
          confidence_score: number
          lane_pair_id: string
          rate_card_id: string
        }[]
      }
      find_linkable_charges_for_template: {
        Args: { p_template_id: string }
        Returns: {
          charge_amount: number
          charge_code_id: string
          charge_currency: string
          charge_id: string
          charge_uom: string
          lane_destination: string
          lane_origin: string
          lane_pair_id: string
          lane_pod: string
          lane_pol: string
          rate_card_account_name: string
          rate_card_id: string
          rate_card_name: string
          rate_card_status: string
        }[]
      }
      find_lsp_by_tax_id: {
        Args: { p_shipper_account_id?: string; p_tax_id: string }
        Returns: {
          lsp_account_id: string
          lsp_name: string
          match_type: string
          vendor_relationship_id: string
        }[]
      }
      fix_missing_vendor_relationships: {
        Args: never
        Returns: {
          shipper_account_id: string
          status: string
          user_email: string
          user_id: string
          vendor_account_id: string
        }[]
      }
      fix_rate_card_version_active_status: {
        Args: { p_rate_card_id: string }
        Returns: Json
      }
      force_refresh_validation: {
        Args: { p_invoice_id: string }
        Returns: undefined
      }
      generate_customer_code: { Args: { lsp_id: string }; Returns: string }
      generate_rate_card_id: {
        Args: {
          p_base_currency?: string
          p_service_type?: string
          p_vendor_code?: string
        }
        Returns: string
      }
      generate_rate_card_version_id: {
        Args: { p_base_rate_card_id: string; p_version_number: number }
        Returns: string
      }
      generate_subcontractor_code: {
        Args: { p_primary_lsp_id: string }
        Returns: string
      }
      get_account_billable_lane_pairs: {
        Args: { p_account_id: string }
        Returns: {
          total_billable_lane_pairs: number
          total_carrier_duplicates: number
          total_configured_entries: number
          total_rate_cards: number
        }[]
      }
      get_account_invitations: {
        Args: { account_slug: string }
        Returns: {
          account_id: string
          created_at: string
          email: string
          expires_at: string
          id: number
          invited_by: string
          inviter_email: string
          inviter_name: string
          role: string
          updated_at: string
        }[]
      }
      get_account_members: {
        Args: { account_slug: string }
        Returns: {
          account_id: string
          created_at: string
          email: string
          id: string
          name: string
          picture_url: string
          primary_owner_user_id: string
          role: string
          role_hierarchy_level: number
          updated_at: string
          user_id: string
        }[]
      }
      get_account_usage_limits: {
        Args: { p_account_id: string }
        Returns: {
          limit_value: number
          metric_type: Database["public"]["Enums"]["usage_metric_type"]
          overage_allowed: boolean
          overage_rate: number
          tier_display_name: string
          tier_name: string
        }[]
      }
      get_active_container_sizes: {
        Args: never
        Returns: {
          description: string
          height_feet: number
          id: string
          length_feet: number
          size_code: string
          teu_factor: number
        }[]
      }
      get_active_rate_cards_count: {
        Args: { p_account_id: string }
        Returns: number
      }
      get_ai_provider_api_key: {
        Args: {
          p_account_id: string
          p_provider: Database["public"]["Enums"]["ai_provider"]
        }
        Returns: string
      }
      get_applicable_rate_for_invoice: {
        Args: {
          p_customer_account_id: string
          p_invoice_date?: string
          p_lane_pair_id: string
        }
        Returns: {
          charges: Json
          is_spot_rate: boolean
          lane_pair_id: string
          lane_type: string
          rate_card_id: string
          spot_reference: string
        }[]
      }
      get_billable_lane_pairs_breakdown: {
        Args: { p_rate_card_id: string }
        Returns: {
          carrier_count: number
          carrier_names: string[]
          delivery_location_code: string
          origin_location_code: string
          port_of_discharge_code: string
          port_of_loading_code: string
          route_signature: string
        }[]
      }
      get_billable_team_member_count: {
        Args: { p_account_id: string }
        Returns: number
      }
      get_comprehensive_usage_dashboard: {
        Args: { p_account_id: string }
        Returns: Json
      }
      get_config: { Args: never; Returns: Json }
      get_current_user_email: { Args: never; Returns: string }
      get_current_user_id: { Args: never; Returns: string }
      get_customer_accounts_count: {
        Args: { p_account_id: string }
        Returns: number
      }
      get_customer_rate_cards: {
        Args: {
          p_customer_account_id: string
          p_include_personal_account?: boolean
        }
        Returns: {
          account_id: string
          approval_status: string
          base_currency: string
          created_at: string
          effective_from: string
          effective_to: string
          forwarder_name: string
          id: string
          is_active: boolean
          is_latest_version: boolean
          lane_pairs_count: number
          parent_rate_card_id: string
          rate_card_id: string
          rate_card_name: string
          supplier_code: string
          vendor_account_id: string
          vendor_name: string
          vendor_relationship_id: string
          version_notes: string
          version_number: number
        }[]
      }
      get_customized_email_template: {
        Args: { p_account_id: string; p_email_sequence_id: string }
        Returns: {
          additional_recipients: string[]
          email_subject: string
          email_template: string
          is_enabled: boolean
          reply_to_email: string
        }[]
      }
      get_enum_values: { Args: { enum_name: string }; Returns: string[] }
      get_exchange_rate: {
        Args: {
          p_account_id: string
          p_effective_date?: string
          p_from_currency: string
          p_to_currency: string
        }
        Returns: number
      }
      get_invoice_chain: {
        Args: { p_invoice_id: string }
        Returns: {
          account_id: string
          account_name: string
          account_type: string
          created_at: string
          invoice_id: string
          level: number
          marked_up_amount: number
          markup_percentage: number
          markup_type: string
          original_amount: number
          parent_invoice_id: string
        }[]
      }
      get_invoice_dashboard_summary: {
        Args: { target_account_id: string }
        Returns: {
          approved_invoices: number
          discrepancy_amount: number
          discrepancy_count: number
          disputed_invoices: number
          pending_invoices: number
          processed_invoices: number
          total_amount: number
          total_invoices: number
        }[]
      }
      get_invoice_table_status: {
        Args: never
        Returns: {
          record_count: number
          sample_account_id: string
          table_exists: boolean
        }[]
      }
      get_invoice_tasks: {
        Args: { p_invoice_id: string }
        Returns: {
          assignee_account_id: string
          assignee_user_id: string
          category_name: string
          content: string
          created_at: string
          created_by: string
          due_date: string
          id: string
          invoice_id: string
          is_action_item: boolean
          line_item_id: string
          resolved_at: string
          resolved_by: string
          task_category_id: string
          task_status: Database["public"]["Enums"]["task_status"]
        }[]
      }
      get_invoice_validation_summary: {
        Args: { p_invoice_id: string }
        Returns: {
          confidence_score: number
          expected_total: number
          last_validated: string
          line_item_validations: Json
          matched_line_items: number
          total_discrepancies: number
          total_line_items: number
          total_savings: number
          unmatched_line_items: number
          validation_status: string
        }[]
      }
      get_lane_coverage_timeline: {
        Args: {
          p_delivery_code?: string
          p_end_date?: string
          p_origin_code?: string
          p_pod_code?: string
          p_pol_code?: string
          p_shipper_account_id: string
          p_start_date?: string
        }
        Returns: {
          is_active: boolean
          lane_pair_id: string
          rate_card_name: string
          service_scope: string
          valid_from: string
          valid_to: string
          vendor_account_id: string
          vendor_name: string
        }[]
      }
      get_lane_pair_account_for_rate_card: {
        Args: { p_current_account_id: string; p_rate_card_id: string }
        Returns: string
      }
      get_latest_template_version: {
        Args: { p_template_id: string }
        Returns: string
      }
      get_location_type_from_function_codes: {
        Args: { function_codes: string }
        Returns: Database["public"]["Enums"]["location_type"]
      }
      get_locations_by_type: {
        Args: { p_location_type?: Database["public"]["Enums"]["location_type"] }
        Returns: {
          city_name: string
          country_name: string
          description: string
          id: string
          latitude: number
          location_code: string
          location_type: Database["public"]["Enums"]["location_type"]
          longitude: number
        }[]
      }
      get_lsp_connections_count: {
        Args: { p_account_id: string }
        Returns: number
      }
      get_lsp_shipper_connections: {
        Args: { p_lsp_account_id: string }
        Returns: {
          connection_type: string
          created_at: string
          is_active: boolean
          relationship_id: string
          shipper_id: string
        }[]
      }
      get_matching_charge_template: {
        Args: {
          p_container_size_id?: string
          p_container_type_id?: string
          p_destination?: string
          p_lsp_account_id: string
          p_origin?: string
          p_pod?: string
          p_pol?: string
          p_transport_mode?: Database["public"]["Enums"]["transport_mode"]
        }
        Returns: {
          container_size_match: boolean
          container_type_match: boolean
          destination_country_match: boolean
          destination_match: boolean
          match_score: number
          origin_country_match: boolean
          origin_match: boolean
          pod_match: boolean
          pol_match: boolean
          template_id: string
          template_name: string
          transport_mode_match: boolean
        }[]
      }
      get_nonce_status: { Args: { p_id: string }; Returns: Json }
      get_open_task_count: { Args: { p_invoice_id: string }; Returns: number }
      get_parent_templates: {
        Args: { p_template_id: string }
        Returns: {
          destination_match: boolean
          origin_match: boolean
          parent_template_id: string
          parent_template_name: string
          pod_match: boolean
          pol_match: boolean
          specificity_score: number
        }[]
      }
      get_pending_approvals_count: {
        Args: { p_user_id: string }
        Returns: number
      }
      get_pending_validations: {
        Args: { p_limit?: number }
        Returns: {
          account_id: string
          invoice_id: string
        }[]
      }
      get_port_pairs: {
        Args: never
        Returns: {
          pod_code: string
          pod_country: string
          pod_description: string
          pol_code: string
          pol_country: string
          pol_description: string
        }[]
      }
      get_pricing_tier_limits: {
        Args: { p_pricing_tier_id: string }
        Returns: {
          display_name: string
          has_overage_pricing: boolean
          limit_key: string
          limit_value: number
          unit_name: string
        }[]
      }
      get_rate_card_display_info: {
        Args: { p_rate_card_id: string }
        Returns: {
          display_name: string
          is_current_version: boolean
          rate_card_id: string
          version_info: string
        }[]
      }
      get_rate_card_totals_by_segment: {
        Args: {
          p_container_type_id?: string
          p_lane_pair_id?: string
          p_rate_card_id: string
        }
        Returns: {
          charge_count: number
          currency: string
          segment: string
          total_amount: number
        }[]
      }
      get_rate_card_version_history: {
        Args: { p_rate_card_id: string }
        Returns: {
          approval_status: string
          created_at: string
          created_by: string
          id: string
          is_active: boolean
          parent_rate_card_id: string
          rate_card_id: string
          rate_card_name: string
          version_number: number
          version_reason: string
        }[]
      }
      get_rate_card_with_lane_pairs: {
        Args: { p_account_slug: string; p_rate_card_id: string }
        Returns: Json
      }
      get_rate_cards_stats: {
        Args: { p_account_id: string }
        Returns: {
          active_count: number
          inactive_count: number
          pending_count: number
          total_count: number
        }[]
      }
      get_received_customer_invitations: {
        Args: { p_account_id: string }
        Returns: {
          created_at: string
          customer_email: string
          customer_name: string
          expires_at: string
          id: string
          invitation_message: string
          invitation_token: string
          lsp_account_id: string
          lsp_email: string
          lsp_name: string
          lsp_picture_url: string
          lsp_slug: string
        }[]
      }
      get_received_vendor_invitations: {
        Args: { p_account_id: string }
        Returns: {
          created_at: string
          expires_at: string
          id: string
          invitation_message: string
          invitation_token: string
          shipper_account_id: string
          shipper_email: string
          shipper_name: string
          shipper_picture_url: string
          shipper_slug: string
          vendor_email: string
          vendor_name: string
        }[]
      }
      get_revenue_analytics: {
        Args: { p_end_date?: string; p_start_date?: string }
        Returns: {
          active_subscriptions: number
          arr: number
          average_revenue_per_account: number
          churned_mrr: number
          expansion_mrr: number
          month: string
          mrr: number
          new_mrr: number
        }[]
      }
      get_shipper_lsp_connections: {
        Args: { p_shipper_account_id: string }
        Returns: {
          connection_type: string
          created_at: string
          is_active: boolean
          lsp_email: string
          lsp_id: string
          lsp_name: string
          lsp_picture_url: string
          relationship_id: string
        }[]
      }
      get_subcontractor_charge_markup: {
        Args: {
          p_charge_code_id: string
          p_effective_date?: string
          p_subcontractor_relationship_id: string
        }
        Returns: {
          fixed_markup_amount: number
          markup_percentage: number
          markup_type: string
          maximum_markup_amount: number
          minimum_markup_amount: number
        }[]
      }
      get_top_discrepancy_types: {
        Args: { p_account_id: string; p_limit?: number }
        Returns: {
          count: number
          discrepancy_type: string
          total_amount: number
        }[]
      }
      get_transport_mode_container_options: {
        Args: { p_transport_mode_id: string }
        Returns: {
          container_sizes: Json
          container_type: string
          requires_size: boolean
          weight_breaks: Json
        }[]
      }
      get_unified_rate_cards: {
        Args: { p_account_id: string; p_filters?: Json }
        Returns: {
          approval_status: string | null
          base_currency: string | null
          can_manage: boolean | null
          card_origin: string | null
          created_at: string | null
          customer_account_id: string | null
          customer_name: string | null
          customer_slug: string | null
          customer_type: string | null
          effective_from: string | null
          effective_to: string | null
          forwarder_name: string | null
          id: string | null
          is_active: boolean | null
          is_latest_version: boolean | null
          rate_card_id: string | null
          rate_card_name: string | null
          supplier_code: string | null
          updated_at: string | null
          vendor_account_id: string | null
          vendor_name: string | null
          vendor_relationship_id: string | null
          version_number: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "unified_rate_cards_view"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_unique_routes_count: {
        Args: { p_account_id: string }
        Returns: number
      }
      get_unread_notifications_count: {
        Args: { p_user_id: string }
        Returns: number
      }
      get_uom_by_type: {
        Args: { p_uom_type?: Database["public"]["Enums"]["uom_type"] }
        Returns: {
          conversion_factor: number
          description: string
          id: string
          uom_code: string
          uom_name: string
          uom_type: Database["public"]["Enums"]["uom_type"]
        }[]
      }
      get_upper_system_role: { Args: never; Returns: string }
      get_usage_analytics: {
        Args: { p_end_date?: string; p_start_date?: string }
        Returns: {
          active_accounts: number
          daily_usage_trend: Json
          growth_rate: number
          lsp_accounts: number
          metric_breakdown: Json
          new_accounts_count: number
          overage_revenue: number
          shipper_accounts: number
          subscription_revenue: number
          top_accounts: Json
          total_accounts: number
          total_invoices: number
          total_revenue: number
          total_storage_gb: number
          vendor_accounts: number
        }[]
      }
      get_usage_comparison: {
        Args: { p_current_end?: string; p_current_start?: string }
        Returns: {
          change_amount: number
          change_percentage: number
          current_period_usage: number
          metric_type: Database["public"]["Enums"]["usage_metric_type"]
          previous_period_usage: number
        }[]
      }
      get_usage_summary: {
        Args: { p_account_id: string }
        Returns: {
          current_usage: number
          metric_type: string
          overage_allowed: boolean
          overage_rate: number
          percentage_used: number
          usage_limit: number
        }[]
      }
      get_user_assigned_tasks: {
        Args: {
          p_status?: Database["public"]["Enums"]["task_status"]
          p_user_id?: string
        }
        Returns: {
          assignee_account_id: string
          assignee_user_id: string
          category_name: string
          content: string
          created_at: string
          created_by: string
          due_date: string
          id: string
          invoice_account_id: string
          invoice_id: string
          invoice_number: string
          line_item_id: string
          task_category_id: string
          task_status: Database["public"]["Enums"]["task_status"]
        }[]
      }
      get_user_dashboard_config: { Args: { p_user_id?: string }; Returns: Json }
      get_user_invoice_stats: {
        Args: { p_user_id: string }
        Returns: {
          average_response_time_hours: number
          total_approvals_given: number
          total_invoices_processed: number
          total_teams: number
        }[]
      }
      get_user_invoice_summary: { Args: never; Returns: Json }
      get_user_team_account_for_approval: {
        Args: { p_account_type?: string; p_user_email: string }
        Returns: string
      }
      get_validation_result_with_blur: {
        Args: { p_account_id: string; p_invoice_id: string }
        Returns: Json
      }
      get_validation_stats: {
        Args: { p_account_id: string }
        Returns: {
          avg_validation_duration_ms: number
          fail_count: number
          pass_count: number
          pass_rate: number
          pending_rate_card_count: number
          total_discrepancies: number
          total_savings_identified: number
          total_validated: number
        }[]
      }
      get_validation_summary_with_blur: {
        Args: { p_account_id: string; p_invoice_id: string }
        Returns: Json
      }
      get_validation_with_resolutions: {
        Args: { p_invoice_id: string }
        Returns: {
          line_item_id: string
          resolution_notes: string
          resolution_reason: string
          resolution_type: string
          resolved_amount: number
          resolved_at: string
          resolved_by: string
          resolved_rate: number
          validation_id: string
        }[]
      }
      get_vendor_account_for_relationship: {
        Args: { p_shipper_account_id: string; p_user_id: string }
        Returns: {
          is_personal_account: boolean
          vendor_account_id: string
          vendor_account_name: string
          vendor_account_type: string
          vendor_relationship_id: string
        }[]
      }
      get_vendor_lsp_account_info: {
        Args: { p_vendor_relationship_id: string }
        Returns: {
          has_lsp_profile: boolean
          lsp_account_id: string
          lsp_account_name: string
          lsp_account_slug: string
        }[]
      }
      get_vendor_profile_data: { Args: never; Returns: Json }
      get_vendor_rate_cards: {
        Args: { p_vendor_account_id: string }
        Returns: {
          account_id: string
          approval_status: string
          created_at: string
          effective_from: string
          effective_to: string
          id: string
          is_active: boolean
          rate_card_id: string
          rate_card_name: string
          shipper_name: string
          shipper_slug: string
          vendor_relationship_id: string
        }[]
      }
      has_active_subscription: {
        Args: { target_account_id: string }
        Returns: boolean
      }
      has_custom_permission: {
        Args: {
          p_account_id: string
          p_permission: Database["public"]["Enums"]["app_permissions"]
          p_user_id: string
        }
        Returns: boolean
      }
      has_custom_role: {
        Args: { p_account_id: string; p_role_name: string; p_user_id: string }
        Returns: boolean
      }
      has_invoice_permission: {
        Args: {
          permission_name: Database["public"]["Enums"]["app_permissions"]
          target_account_id: string
        }
        Returns: boolean
      }
      has_more_elevated_role: {
        Args: {
          role_name: string
          target_account_id: string
          target_user_id: string
        }
        Returns: boolean
      }
      has_open_tasks: { Args: { p_invoice_id: string }; Returns: boolean }
      has_paid_subscription: {
        Args: { p_account_id: string }
        Returns: boolean
      }
      has_permission: {
        Args: {
          account_id: string
          permission_name: Database["public"]["Enums"]["app_permissions"]
          user_id: string
        }
        Returns: boolean
      }
      has_role_on_account: {
        Args: { account_id: string; account_role?: string }
        Returns: boolean
      }
      has_same_role_hierarchy_level: {
        Args: {
          role_name: string
          target_account_id: string
          target_user_id: string
        }
        Returns: boolean
      }
      has_task_assignment_on_invoice: {
        Args: { p_invoice_id: string; p_user_id: string }
        Returns: boolean
      }
      import_comprehensive_unlocode_data: { Args: never; Returns: number }
      import_sample_rate_cards: {
        Args: { p_account_id: string; p_count?: number }
        Returns: Json
      }
      import_subcontractor_rate_card: {
        Args: {
          p_new_rate_card_name?: string
          p_primary_lsp_account_id: string
          p_source_rate_card_id: string
        }
        Returns: string
      }
      import_unlocode_country_data: { Args: never; Returns: number }
      import_unlocode_csv: {
        Args: { csv_data: string }
        Returns: {
          errors: string[]
          imported_countries: number
          imported_locations: number
          updated_locations: number
        }[]
      }
      initialize_usage_tracking_for_period: {
        Args: {
          p_account_id: string
          p_period_end: string
          p_period_start: string
        }
        Returns: undefined
      }
      initialize_user_dashboard: {
        Args: { p_user_id?: string }
        Returns: undefined
      }
      invoice_needs_validation: {
        Args: { p_invoice_id: string }
        Returns: boolean
      }
      is_aal2: { Args: never; Returns: boolean }
      is_account_owner: { Args: { account_id: string }; Returns: boolean }
      is_account_team_member: {
        Args: { target_account_id: string }
        Returns: boolean
      }
      is_blog_editor: { Args: never; Returns: boolean }
      is_blog_member: { Args: never; Returns: boolean }
      is_cross_account_type_invitation: {
        Args: { inviting_account_id: string; role_name: string }
        Returns: boolean
      }
      is_customer_of_lsp: {
        Args: { lsp_account_id: string; user_id: string }
        Returns: boolean
      }
      is_feature_restricted: {
        Args: { feature_name?: string; target_account_id: string }
        Returns: boolean
      }
      is_lsp_profile_complete: {
        Args: { p_account_id: string }
        Returns: boolean
      }
      is_mfa_compliant: { Args: never; Returns: boolean }
      is_other_charge_code: {
        Args: { p_charge_code_id: string }
        Returns: boolean
      }
      is_set: { Args: { field_name: string }; Returns: boolean }
      is_shipment_document_owner_party: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: boolean
      }
      is_shipment_document_party: {
        Args: { p_entity_id: string; p_entity_type: string; p_level: string }
        Returns: boolean
      }
      is_shipment_document_vendor_party: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: boolean
      }
      is_shipment_manageable: {
        Args: { p_shipment_id: string }
        Returns: boolean
      }
      is_shipment_party: {
        Args: {
          p_account_id: string
          p_level: string
          p_vendor_relationship_id: string
        }
        Returns: boolean
      }
      is_subcontractor: {
        Args: {
          p_primary_lsp_account_id: string
          p_subcontractor_account_id: string
        }
        Returns: boolean
      }
      is_super_admin: { Args: never; Returns: boolean }
      is_team_member: {
        Args: { account_id: string; user_id: string }
        Returns: boolean
      }
      is_user_subcontractor: {
        Args: { p_primary_lsp_account_id: string; p_user_id: string }
        Returns: boolean
      }
      is_vendor_for_account: {
        Args: { p_account_id: string; p_user_id: string }
        Returns: boolean
      }
      is_vendor_member: {
        Args: { p_account_id: string; p_user_id: string }
        Returns: boolean
      }
      mark_validation_failed_with_retry: {
        Args: {
          p_account_id: string
          p_current_attempts?: number
          p_error_message: string
          p_invoice_id: string
        }
        Returns: {
          is_permanent_failure: boolean
          new_status: string
          retry_after: string
          validation_id: string
        }[]
      }
      mark_validation_in_progress: {
        Args: { p_validation_id: string }
        Returns: boolean
      }
      mark_validation_in_progress_by_invoice: {
        Args: { p_account_id: string; p_invoice_id: string }
        Returns: string
      }
      merge_pending_carrier: {
        Args: { pending_carrier_id: string; target_carrier_id: string }
        Returns: undefined
      }
      merge_vendor_rate_cards_to_lsp: {
        Args: { p_lsp_account_id: string; p_vendor_account_id: string }
        Returns: Json
      }
      migrate_vendor_data_to_lsp: {
        Args: { p_lsp_account_id: string }
        Returns: boolean
      }
      normalize_tax_id: { Args: { raw_tax_id: string }; Returns: string }
      parse_unlocode: {
        Args: { locode: string }
        Returns: {
          country_code: string
          location_code: string
        }[]
      }
      parse_unlocode_coordinates: {
        Args: { coord_string: string }
        Returns: {
          latitude: number
          longitude: number
        }[]
      }
      process_approval_response: {
        Args: {
          p_approval_id: string
          p_approved: boolean
          p_magic_token?: string
          p_response_notes?: string
        }
        Returns: {
          account_id: string
          approval_context: Json
          approval_type: string
          approver_email: string
          approver_name: string | null
          approver_user_id: string | null
          created_at: string
          id: string
          invoice_id: string
          is_team_member: boolean
          magic_token: string | null
          message: string | null
          requested_at: string
          requested_by: string | null
          responded_at: string | null
          response_notes: string | null
          status: string | null
          token_expires_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "invoice_approval_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      process_billing_cycle_end: {
        Args: { p_billing_cycle_id: string }
        Returns: undefined
      }
      process_metered_charges: {
        Args: { p_billing_cycle_id: string }
        Returns: undefined
      }
      process_rate_card_approval: {
        Args: {
          p_action: string
          p_approval_token: string
          p_comments?: string
        }
        Returns: Json
      }
      process_usage_events_batch: { Args: never; Returns: undefined }
      propagate_template_to_rate_card: {
        Args: { p_rate_card_id: string; p_template_id: string }
        Returns: Json
      }
      queue_batch_validation: {
        Args: { p_account_id: string; p_invoice_ids: string[] }
        Returns: number
      }
      queue_invoices_for_validation: {
        Args: { p_shipper_account_id: string; p_vendor_account_id: string }
        Returns: {
          invoice_id: string
        }[]
      }
      rate_card_party_may_edit: {
        Args: { p_account: string }
        Returns: boolean
      }
      recalculate_all_lsp_rate_card_usage: { Args: never; Returns: undefined }
      recalculate_all_rate_card_usage: { Args: never; Returns: undefined }
      recalculate_lsp_rate_card_usage: {
        Args: { p_account_id: string }
        Returns: undefined
      }
      recalculate_rate_card_usage: {
        Args: { p_account_id: string }
        Returns: undefined
      }
      reject_invoice: {
        Args: { p_comments: string; p_invoice_id: string }
        Returns: Json
      }
      reject_pending_carrier: {
        Args: { p_carrier_id: string }
        Returns: undefined
      }
      resend_business_invitation: {
        Args: { p_account_id: string }
        Returns: Json
      }
      resend_customer_invitation: {
        Args: { p_invitation_id: string }
        Returns: string
      }
      reset_usage_alerts: { Args: never; Returns: undefined }
      resolve_po_mapping: {
        Args: {
          p_account_id: string
          p_purchase_order_id: string
          p_shipment_id: string
        }
        Returns: undefined
      }
      revoke_nonce: {
        Args: { p_id: string; p_reason?: string }
        Returns: boolean
      }
      schedule_process_usage_events: { Args: never; Returns: undefined }
      search_locations: {
        Args: { p_search_text: string }
        Returns: {
          city_name: string
          country_name: string
          description: string
          id: string
          location_code: string
          location_type: Database["public"]["Enums"]["location_type"]
        }[]
      }
      seed_sample_exchange_rates: {
        Args: { p_account_id: string }
        Returns: number
      }
      send_billing_summary_for_account: {
        Args: { p_account_id: string }
        Returns: undefined
      }
      send_monthly_billing_summaries: { Args: never; Returns: undefined }
      set_subcontractor_charge_code_markups: {
        Args: { p_markups: Json; p_subcontractor_relationship_id: string }
        Returns: number
      }
      setup_email_ingestion: {
        Args: { base_email?: string; target_account_id: string }
        Returns: string
      }
      should_blur_validation_details: {
        Args: {
          p_account_id: string
          p_discrepancy_count: number
          p_validation_status: string
        }
        Returns: boolean
      }
      submit_rate_card_for_approval: {
        Args: { p_approvers?: Json; p_rate_card_id: string }
        Returns: Json
      }
      team_account_workspace: {
        Args: { account_slug: string }
        Returns: {
          account_type: string
          id: string
          name: string
          permissions: Database["public"]["Enums"]["app_permissions"][]
          picture_url: string
          primary_owner_user_id: string
          role: string
          role_hierarchy_level: number
          slug: string
          subscription_status: Database["public"]["Enums"]["subscription_status"]
        }[]
      }
      toggle_rate_card_archive: {
        Args: { p_archive?: boolean; p_rate_card_id: string }
        Returns: Json
      }
      track_api_call: {
        Args: {
          p_endpoint: string
          p_method?: string
          p_response_time_ms?: number
        }
        Returns: undefined
      }
      track_custom_usage: {
        Args: { p_event_name: string; p_metadata?: Json; p_quantity?: number }
        Returns: undefined
      }
      track_resource_usage: {
        Args: {
          p_account_id: string
          p_quantity?: number
          p_resource_type: string
        }
        Returns: undefined
      }
      track_usage: {
        Args: {
          p_account_id: string
          p_metadata?: Json
          p_metric_type: Database["public"]["Enums"]["usage_metric_type"]
          p_quantity: number
          p_unit: string
        }
        Returns: undefined
      }
      track_usage_event: {
        Args: {
          p_account_id: string
          p_metadata?: Json
          p_metric_type: Database["public"]["Enums"]["usage_metric_type"]
          p_quantity?: number
          p_user_id?: string
        }
        Returns: string
      }
      track_user_sign_in: { Args: { p_user_id: string }; Returns: undefined }
      transfer_team_account_ownership: {
        Args: { new_owner_id: string; target_account_id: string }
        Returns: undefined
      }
      trz_outside_party_grant_refused: {
        Args: { p_account: string; p_role: string }
        Returns: boolean
      }
      trz_owner_grant_refused: {
        Args: { p_account: string; p_role: string }
        Returns: boolean
      }
      update_account_member_role: {
        Args: {
          new_role: string
          target_account_id: string
          target_user_id: string
        }
        Returns: undefined
      }
      update_invoice_chain: {
        Args: { p_invoice_id: string }
        Returns: undefined
      }
      update_lsp_banking_details: {
        Args: { p_account_id: string; p_banking_details: Json }
        Returns: undefined
      }
      update_rate_card_approvers: {
        Args: { p_approvers: Json; p_rate_card_id: string }
        Returns: Json
      }
      upsert_order: {
        Args: {
          billing_provider: Database["public"]["Enums"]["billing_provider"]
          currency: string
          line_items: Json
          status: Database["public"]["Enums"]["payment_status"]
          target_account_id: string
          target_customer_id: string
          target_order_id: string
          total_amount: number
        }
        Returns: {
          account_id: string
          billing_customer_id: number
          billing_provider: Database["public"]["Enums"]["billing_provider"]
          created_at: string
          currency: string
          id: string
          status: Database["public"]["Enums"]["payment_status"]
          total_amount: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      upsert_subscription: {
        Args: {
          active: boolean
          billing_provider: Database["public"]["Enums"]["billing_provider"]
          cancel_at_period_end: boolean
          currency: string
          line_items: Json
          period_ends_at: string
          period_starts_at: string
          status: Database["public"]["Enums"]["subscription_status"]
          target_account_id: string
          target_customer_id: string
          target_subscription_id: string
          trial_ends_at?: string
          trial_starts_at?: string
        }
        Returns: {
          account_id: string
          active: boolean
          billing_customer_id: number
          billing_provider: Database["public"]["Enums"]["billing_provider"]
          cancel_at_period_end: boolean
          created_at: string
          currency: string
          id: string
          period_ends_at: string
          period_starts_at: string
          status: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at: string | null
          trial_starts_at: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "subscriptions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      user_has_vendor_account: { Args: { p_user_id: string }; Returns: boolean }
      validate_abn: { Args: { abn: string }; Returns: boolean }
      validate_invoice_against_rate_card: {
        Args: { p_invoice_id: string; p_rate_card_id: string }
        Returns: {
          discrepancy_type: Database["public"]["Enums"]["discrepancy_type"]
          expected_rate: number
          invoiced_rate: number
          is_discrepancy: boolean
          line_item_id: string
          rate_difference: number
        }[]
      }
      validate_percentage_charge_bases: {
        Args: { p_charges: Json }
        Returns: {
          charge_index: number
          error_message: string
          error_type: string
        }[]
      }
      validate_rate_card_for_assignment: {
        Args: { p_rate_card_id: string }
        Returns: Json
      }
      vendor_should_show_lsp_profile: {
        Args: { p_vendor_relationship_id: string }
        Returns: boolean
      }
      verify_nonce: {
        Args: {
          p_ip?: unknown
          p_max_verification_attempts?: number
          p_purpose: string
          p_required_scopes?: string[]
          p_token: string
          p_user_agent?: string
          p_user_id?: string
        }
        Returns: Json
      }
    }
    Enums: {
      agreement_type: "contract" | "spot_rate" | "tender" | "master_agreement"
      ai_provider: "gemini" | "claude" | "openai"
      app_permissions:
        | "roles.manage"
        | "billing.manage"
        | "settings.manage"
        | "members.manage"
        | "invites.manage"
        | "invoices.view"
        | "invoices.process"
        | "invoices.approve"
        | "invoices.admin"
        | "rate_cards.view"
        | "rate_cards.manage"
        | "carriers.view"
        | "carriers.manage"
        | "organizations.view"
        | "organizations.manage"
        | "email_settings.view"
        | "email_settings.manage"
        | "reports.view"
        | "reports.export"
        | "rate_cards.create"
        | "rate_cards.edit"
        | "rate_cards.approve"
        | "vendors.manage"
        | "vendors.view"
        | "invoices.create"
        | "rfq.create"
        | "rfq.manage"
        | "analytics.view"
        | "analytics.export"
        | "connections.approve"
        | "connections.manage"
        | "shipments.create"
        | "shipments.track"
        | "audit.view"
        | "audit.manage"
        | "subcontractors.manage"
        | "partners.manage"
        | "tax_rates.view"
        | "tax_rates.manage"
        | "shipments.view"
        | "shipments.manage"
        | "shipments.admin"
        | "purchase_orders.view"
        | "purchase_orders.manage"
      billing_provider: "stripe" | "lemon-squeezy" | "paddle" | "manual"
      blog_member_role: "author" | "editor"
      blog_post_status: "draft" | "review" | "published" | "pending"
      charge_segment: "ORG" | "PTP" | "DEST" | "MGMT"
      charge_uom: "M3" | "CNT" | "%" | "EA" | "DAY" | "HRS" | "DOC" | "KG"
      container_type: "fcl" | "lcl" | "air_cargo" | "break_bulk" | "ro_ro"
      discrepancy_type:
        | "rate_mismatch"
        | "quantity_mismatch"
        | "service_mismatch"
        | "surcharge_mismatch"
        | "currency_mismatch"
      document_entity_type: "hbl" | "container"
      email_status: "pending" | "processing" | "processed" | "failed"
      geo_scope_type:
        | "ORIGIN_COUNTRY"
        | "DEST_COUNTRY"
        | "ORIGIN_UNLOCODE"
        | "DEST_UNLOCODE"
        | "POL_UNLOCODE"
        | "POD_UNLOCODE"
      invoice_status:
        | "received"
        | "processing"
        | "pending_rate_card"
        | "validated"
        | "discrepancy_found"
        | "approved"
        | "disputed"
        | "paid"
        | "extracted"
      location_type:
        | "PORT"
        | "AIRPORT"
        | "RAIL"
        | "CITY"
        | "BORDER"
        | "DEPOT"
        | "WAREHOUSE"
        | "FACTORY"
      mbl_status: "pending" | "departed" | "in_transit" | "arrived" | "closed"
      notification_channel: "in_app" | "email"
      notification_type:
        | "info"
        | "warning"
        | "error"
        | "approval_request"
        | "approval_response"
      payment_status: "pending" | "succeeded" | "failed"
      po_change_source: "user" | "system"
      po_lsp_assignment_status:
        | "pending"
        | "accepted"
        | "declined"
        | "cancelled"
      po_status: "draft" | "active" | "shipped" | "closed"
      po_type: "ex_china" | "local_pick"
      service_scope:
        | "DOOR_TO_DOOR"
        | "DOOR_TO_PORT"
        | "PORT_TO_PORT"
        | "PORT_TO_DOOR"
      shipment_change_source: "template" | "manual" | "system"
      shipment_document_status: "active" | "superseded" | "deleted"
      shipment_document_type:
        | "bill_of_lading"
        | "packing_list"
        | "commercial_invoice"
        | "arrival_notice"
        | "delivery_order"
        | "customs_entry"
        | "certificate_of_origin"
        | "dg_declaration"
        | "insurance_certificate"
        | "fumigation_certificate"
        | "other"
      shipment_phase: "origin" | "in_transit" | "final_mile"
      shipment_po_link_status: "matched" | "unmatched" | "no_po"
      shipment_status:
        | "created"
        | "booked"
        | "in_transit"
        | "arrived"
        | "customs"
        | "delivered"
        | "completed"
        | "cancelled"
      subscription_item_type: "flat" | "per_seat" | "metered"
      subscription_status:
        | "active"
        | "trialing"
        | "past_due"
        | "canceled"
        | "unpaid"
        | "incomplete"
        | "incomplete_expired"
        | "paused"
      task_status: "open" | "in_progress" | "resolved" | "cancelled"
      tax_identifier_type:
        | "abn"
        | "acn"
        | "gst_au"
        | "nzbn"
        | "gst_nz"
        | "gstin"
        | "pan"
        | "vat_gb"
        | "vat_eu"
        | "eori"
        | "ein"
        | "duns"
        | "uen"
        | "gst_sg"
        | "tax_id"
        | "business_reg"
        | "other"
      transport_mode: "air" | "sea" | "road" | "rail" | "multimodal"
      uom_type:
        | "CONTAINER"
        | "VOLUME"
        | "WEIGHT"
        | "DIMENSION"
        | "PIECE"
        | "TIME"
        | "PERCENTAGE"
        | "SHIPMENT"
      usage_metric_type:
        | "invoices_processed"
        | "api_calls"
        | "storage_gb"
        | "rate_cards_active"
        | "users_active"
        | "email_notifications"
        | "custom_integrations"
        | "customer_accounts"
        | "lane_pairs"
        | "ai_input_tokens"
        | "ai_output_tokens"
        | "ai_total_tokens"
        | "lsp_connections"
      usage_metrics:
        | "invoices_processed"
        | "storage_gb"
        | "users_active"
        | "rate_cards_active"
        | "api_calls"
        | "email_notifications"
        | "custom_integrations"
    }
    CompositeTypes: {
      invitation: {
        email: string | null
        role: string | null
      }
    }
  }
  storage: {
    Tables: {
      buckets: {
        Row: {
          allowed_mime_types: string[] | null
          avif_autodetection: boolean | null
          created_at: string | null
          file_size_limit: number | null
          id: string
          name: string
          owner: string | null
          owner_id: string | null
          public: boolean | null
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string | null
        }
        Insert: {
          allowed_mime_types?: string[] | null
          avif_autodetection?: boolean | null
          created_at?: string | null
          file_size_limit?: number | null
          id: string
          name: string
          owner?: string | null
          owner_id?: string | null
          public?: boolean | null
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string | null
        }
        Update: {
          allowed_mime_types?: string[] | null
          avif_autodetection?: boolean | null
          created_at?: string | null
          file_size_limit?: number | null
          id?: string
          name?: string
          owner?: string | null
          owner_id?: string | null
          public?: boolean | null
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string | null
        }
        Relationships: []
      }
      buckets_analytics: {
        Row: {
          created_at: string
          deleted_at: string | null
          format: string
          id: string
          name: string
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          format?: string
          id?: string
          name: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          format?: string
          id?: string
          name?: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Relationships: []
      }
      buckets_vectors: {
        Row: {
          created_at: string
          id: string
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          id: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Relationships: []
      }
      iceberg_namespaces: {
        Row: {
          bucket_name: string
          catalog_id: string
          created_at: string
          id: string
          metadata: Json
          name: string
          updated_at: string
        }
        Insert: {
          bucket_name: string
          catalog_id: string
          created_at?: string
          id?: string
          metadata?: Json
          name: string
          updated_at?: string
        }
        Update: {
          bucket_name?: string
          catalog_id?: string
          created_at?: string
          id?: string
          metadata?: Json
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "iceberg_namespaces_catalog_id_fkey"
            columns: ["catalog_id"]
            isOneToOne: false
            referencedRelation: "buckets_analytics"
            referencedColumns: ["id"]
          },
        ]
      }
      iceberg_tables: {
        Row: {
          bucket_name: string
          catalog_id: string
          created_at: string
          id: string
          location: string
          name: string
          namespace_id: string
          remote_table_id: string | null
          shard_id: string | null
          shard_key: string | null
          updated_at: string
        }
        Insert: {
          bucket_name: string
          catalog_id: string
          created_at?: string
          id?: string
          location: string
          name: string
          namespace_id: string
          remote_table_id?: string | null
          shard_id?: string | null
          shard_key?: string | null
          updated_at?: string
        }
        Update: {
          bucket_name?: string
          catalog_id?: string
          created_at?: string
          id?: string
          location?: string
          name?: string
          namespace_id?: string
          remote_table_id?: string | null
          shard_id?: string | null
          shard_key?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "iceberg_tables_catalog_id_fkey"
            columns: ["catalog_id"]
            isOneToOne: false
            referencedRelation: "buckets_analytics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "iceberg_tables_namespace_id_fkey"
            columns: ["namespace_id"]
            isOneToOne: false
            referencedRelation: "iceberg_namespaces"
            referencedColumns: ["id"]
          },
        ]
      }
      migrations: {
        Row: {
          executed_at: string | null
          hash: string
          id: number
          name: string
        }
        Insert: {
          executed_at?: string | null
          hash: string
          id: number
          name: string
        }
        Update: {
          executed_at?: string | null
          hash?: string
          id?: number
          name?: string
        }
        Relationships: []
      }
      objects: {
        Row: {
          bucket_id: string | null
          created_at: string | null
          id: string
          last_accessed_at: string | null
          metadata: Json | null
          name: string | null
          owner: string | null
          owner_id: string | null
          path_tokens: string[] | null
          updated_at: string | null
          user_metadata: Json | null
          version: string | null
        }
        Insert: {
          bucket_id?: string | null
          created_at?: string | null
          id?: string
          last_accessed_at?: string | null
          metadata?: Json | null
          name?: string | null
          owner?: string | null
          owner_id?: string | null
          path_tokens?: string[] | null
          updated_at?: string | null
          user_metadata?: Json | null
          version?: string | null
        }
        Update: {
          bucket_id?: string | null
          created_at?: string | null
          id?: string
          last_accessed_at?: string | null
          metadata?: Json | null
          name?: string | null
          owner?: string | null
          owner_id?: string | null
          path_tokens?: string[] | null
          updated_at?: string | null
          user_metadata?: Json | null
          version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "objects_bucketId_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      s3_multipart_uploads: {
        Row: {
          bucket_id: string
          created_at: string
          id: string
          in_progress_size: number
          key: string
          metadata: Json | null
          owner_id: string | null
          upload_signature: string
          user_metadata: Json | null
          version: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          id: string
          in_progress_size?: number
          key: string
          metadata?: Json | null
          owner_id?: string | null
          upload_signature: string
          user_metadata?: Json | null
          version: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          id?: string
          in_progress_size?: number
          key?: string
          metadata?: Json | null
          owner_id?: string | null
          upload_signature?: string
          user_metadata?: Json | null
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "s3_multipart_uploads_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      s3_multipart_uploads_parts: {
        Row: {
          bucket_id: string
          created_at: string
          etag: string
          id: string
          key: string
          owner_id: string | null
          part_number: number
          size: number
          upload_id: string
          version: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          etag: string
          id?: string
          key: string
          owner_id?: string | null
          part_number: number
          size?: number
          upload_id: string
          version: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          etag?: string
          id?: string
          key?: string
          owner_id?: string | null
          part_number?: number
          size?: number
          upload_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "s3_multipart_uploads_parts_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "s3_multipart_uploads_parts_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "s3_multipart_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      vector_indexes: {
        Row: {
          bucket_id: string
          created_at: string
          data_type: string
          dimension: number
          distance_metric: string
          id: string
          metadata_configuration: Json | null
          name: string
          updated_at: string
        }
        Insert: {
          bucket_id: string
          created_at?: string
          data_type: string
          dimension: number
          distance_metric: string
          id?: string
          metadata_configuration?: Json | null
          name: string
          updated_at?: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          data_type?: string
          dimension?: number
          distance_metric?: string
          id?: string
          metadata_configuration?: Json | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vector_indexes_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets_vectors"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      allow_any_operation: {
        Args: { expected_operations: string[] }
        Returns: boolean
      }
      allow_only_operation: {
        Args: { expected_operation: string }
        Returns: boolean
      }
      can_insert_object: {
        Args: { bucketid: string; metadata: Json; name: string; owner: string }
        Returns: undefined
      }
      extension: { Args: { name: string }; Returns: string }
      filename: { Args: { name: string }; Returns: string }
      foldername: { Args: { name: string }; Returns: string[] }
      get_common_prefix: {
        Args: { p_delimiter: string; p_key: string; p_prefix: string }
        Returns: string
      }
      get_size_by_bucket: {
        Args: never
        Returns: {
          bucket_id: string
          size: number
        }[]
      }
      list_multipart_uploads_with_delimiter: {
        Args: {
          bucket_id: string
          delimiter_param: string
          max_keys?: number
          next_key_token?: string
          next_upload_token?: string
          prefix_param: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
        }[]
      }
      list_objects_with_delimiter: {
        Args: {
          _bucket_id: string
          delimiter_param: string
          max_keys?: number
          next_token?: string
          prefix_param: string
          sort_order?: string
          start_after?: string
        }
        Returns: {
          created_at: string
          id: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
      operation: { Args: never; Returns: string }
      search: {
        Args: {
          bucketname: string
          levels?: number
          limits?: number
          offsets?: number
          prefix: string
          search?: string
          sortcolumn?: string
          sortorder?: string
        }
        Returns: {
          created_at: string
          id: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
      search_by_timestamp: {
        Args: {
          p_bucket_id: string
          p_level: number
          p_limit: number
          p_prefix: string
          p_sort_column: string
          p_sort_column_after: string
          p_sort_order: string
          p_start_after: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
      search_v2: {
        Args: {
          bucket_name: string
          levels?: number
          limits?: number
          prefix: string
          sort_column?: string
          sort_column_after?: string
          sort_order?: string
          start_after?: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
        }[]
      }
    }
    Enums: {
      buckettype: "STANDARD" | "ANALYTICS" | "VECTOR"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      agreement_type: ["contract", "spot_rate", "tender", "master_agreement"],
      ai_provider: ["gemini", "claude", "openai"],
      app_permissions: [
        "roles.manage",
        "billing.manage",
        "settings.manage",
        "members.manage",
        "invites.manage",
        "invoices.view",
        "invoices.process",
        "invoices.approve",
        "invoices.admin",
        "rate_cards.view",
        "rate_cards.manage",
        "carriers.view",
        "carriers.manage",
        "organizations.view",
        "organizations.manage",
        "email_settings.view",
        "email_settings.manage",
        "reports.view",
        "reports.export",
        "rate_cards.create",
        "rate_cards.edit",
        "rate_cards.approve",
        "vendors.manage",
        "vendors.view",
        "invoices.create",
        "rfq.create",
        "rfq.manage",
        "analytics.view",
        "analytics.export",
        "connections.approve",
        "connections.manage",
        "shipments.create",
        "shipments.track",
        "audit.view",
        "audit.manage",
        "subcontractors.manage",
        "partners.manage",
        "tax_rates.view",
        "tax_rates.manage",
        "shipments.view",
        "shipments.manage",
        "shipments.admin",
        "purchase_orders.view",
        "purchase_orders.manage",
      ],
      billing_provider: ["stripe", "lemon-squeezy", "paddle", "manual"],
      blog_member_role: ["author", "editor"],
      blog_post_status: ["draft", "review", "published", "pending"],
      charge_segment: ["ORG", "PTP", "DEST", "MGMT"],
      charge_uom: ["M3", "CNT", "%", "EA", "DAY", "HRS", "DOC", "KG"],
      container_type: ["fcl", "lcl", "air_cargo", "break_bulk", "ro_ro"],
      discrepancy_type: [
        "rate_mismatch",
        "quantity_mismatch",
        "service_mismatch",
        "surcharge_mismatch",
        "currency_mismatch",
      ],
      document_entity_type: ["hbl", "container"],
      email_status: ["pending", "processing", "processed", "failed"],
      geo_scope_type: [
        "ORIGIN_COUNTRY",
        "DEST_COUNTRY",
        "ORIGIN_UNLOCODE",
        "DEST_UNLOCODE",
        "POL_UNLOCODE",
        "POD_UNLOCODE",
      ],
      invoice_status: [
        "received",
        "processing",
        "pending_rate_card",
        "validated",
        "discrepancy_found",
        "approved",
        "disputed",
        "paid",
        "extracted",
      ],
      location_type: [
        "PORT",
        "AIRPORT",
        "RAIL",
        "CITY",
        "BORDER",
        "DEPOT",
        "WAREHOUSE",
        "FACTORY",
      ],
      mbl_status: ["pending", "departed", "in_transit", "arrived", "closed"],
      notification_channel: ["in_app", "email"],
      notification_type: [
        "info",
        "warning",
        "error",
        "approval_request",
        "approval_response",
      ],
      payment_status: ["pending", "succeeded", "failed"],
      po_change_source: ["user", "system"],
      po_lsp_assignment_status: [
        "pending",
        "accepted",
        "declined",
        "cancelled",
      ],
      po_status: ["draft", "active", "shipped", "closed"],
      po_type: ["ex_china", "local_pick"],
      service_scope: [
        "DOOR_TO_DOOR",
        "DOOR_TO_PORT",
        "PORT_TO_PORT",
        "PORT_TO_DOOR",
      ],
      shipment_change_source: ["template", "manual", "system"],
      shipment_document_status: ["active", "superseded", "deleted"],
      shipment_document_type: [
        "bill_of_lading",
        "packing_list",
        "commercial_invoice",
        "arrival_notice",
        "delivery_order",
        "customs_entry",
        "certificate_of_origin",
        "dg_declaration",
        "insurance_certificate",
        "fumigation_certificate",
        "other",
      ],
      shipment_phase: ["origin", "in_transit", "final_mile"],
      shipment_po_link_status: ["matched", "unmatched", "no_po"],
      shipment_status: [
        "created",
        "booked",
        "in_transit",
        "arrived",
        "customs",
        "delivered",
        "completed",
        "cancelled",
      ],
      subscription_item_type: ["flat", "per_seat", "metered"],
      subscription_status: [
        "active",
        "trialing",
        "past_due",
        "canceled",
        "unpaid",
        "incomplete",
        "incomplete_expired",
        "paused",
      ],
      task_status: ["open", "in_progress", "resolved", "cancelled"],
      tax_identifier_type: [
        "abn",
        "acn",
        "gst_au",
        "nzbn",
        "gst_nz",
        "gstin",
        "pan",
        "vat_gb",
        "vat_eu",
        "eori",
        "ein",
        "duns",
        "uen",
        "gst_sg",
        "tax_id",
        "business_reg",
        "other",
      ],
      transport_mode: ["air", "sea", "road", "rail", "multimodal"],
      uom_type: [
        "CONTAINER",
        "VOLUME",
        "WEIGHT",
        "DIMENSION",
        "PIECE",
        "TIME",
        "PERCENTAGE",
        "SHIPMENT",
      ],
      usage_metric_type: [
        "invoices_processed",
        "api_calls",
        "storage_gb",
        "rate_cards_active",
        "users_active",
        "email_notifications",
        "custom_integrations",
        "customer_accounts",
        "lane_pairs",
        "ai_input_tokens",
        "ai_output_tokens",
        "ai_total_tokens",
        "lsp_connections",
      ],
      usage_metrics: [
        "invoices_processed",
        "storage_gb",
        "users_active",
        "rate_cards_active",
        "api_calls",
        "email_notifications",
        "custom_integrations",
      ],
    },
  },
  storage: {
    Enums: {
      buckettype: ["STANDARD", "ANALYTICS", "VECTOR"],
    },
  },
} as const

