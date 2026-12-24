
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "businesses": {
                  Row: {
                    "address": string | null,"bank_account_name": string | null,"bank_account_number": string | null,"contact_person": string | null,"created_at": string,"credit_note_prefix": string,"currency": string,"default_payment_terms": number,"default_quote_validity_days": number,"email": string | null,"gst_number": string | null,"gst_rate_bp": number,"gst_registered": boolean,"id": string,"invoice_prefix": string,"logo_path": string | null,"name": string,"next_credit_note_number": number,"next_invoice_number": number,"next_quote_number": number,"owner_id": string,"payment_instructions": string | null,"phone": string | null,"quote_prefix": string,"updated_at": string,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"bank_account_name"?: string | null,"bank_account_number"?: string | null,"contact_person"?: string | null,"created_at"?: string,"credit_note_prefix"?: string,"currency"?: string,"default_payment_terms"?: number,"default_quote_validity_days"?: number,"email"?: string | null,"gst_number"?: string | null,"gst_rate_bp"?: number,"gst_registered"?: boolean,"id"?: string,"invoice_prefix"?: string,"logo_path"?: string | null,"name": string,"next_credit_note_number"?: number,"next_invoice_number"?: number,"next_quote_number"?: number,"owner_id": string,"payment_instructions"?: string | null,"phone"?: string | null,"quote_prefix"?: string,"updated_at"?: string,"website"?: string | null
                  }
                  Update: {
                    "address"?: string | null,"bank_account_name"?: string | null,"bank_account_number"?: string | null,"contact_person"?: string | null,"created_at"?: string,"credit_note_prefix"?: string,"currency"?: string,"default_payment_terms"?: number,"default_quote_validity_days"?: number,"email"?: string | null,"gst_number"?: string | null,"gst_rate_bp"?: number,"gst_registered"?: boolean,"id"?: string,"invoice_prefix"?: string,"logo_path"?: string | null,"name"?: string,"next_credit_note_number"?: number,"next_invoice_number"?: number,"next_quote_number"?: number,"owner_id"?: string,"payment_instructions"?: string | null,"phone"?: string | null,"quote_prefix"?: string,"updated_at"?: string,"website"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "businesses_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"catalogue_items": {
                  Row: {
                    "active": boolean,"business_id": string,"created_at": string,"description": string | null,"id": string,"name": string,"unit_price_minor": number,"unit_type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"business_id": string,"created_at"?: string,"description"?: string | null,"id"?: string,"name": string,"unit_price_minor": number,"unit_type"?: string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"business_id"?: string,"created_at"?: string,"description"?: string | null,"id"?: string,"name"?: string,"unit_price_minor"?: number,"unit_type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "catalogue_items_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"credit_note_items": {
                  Row: {
                    "credit_note_id": string,"description": string,"id": string,"invoice_item_id": string | null,"line_total_minor": number,"quantity": number,"sort_order": number,"unit_price_minor": number
                  }
                  ComputedFields: never
                  Insert: {
                    "credit_note_id": string,"description": string,"id"?: string,"invoice_item_id"?: string | null,"line_total_minor": number,"quantity": number,"sort_order"?: number,"unit_price_minor": number
                  }
                  Update: {
                    "credit_note_id"?: string,"description"?: string,"id"?: string,"invoice_item_id"?: string | null,"line_total_minor"?: number,"quantity"?: number,"sort_order"?: number,"unit_price_minor"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "credit_note_items_credit_note_id_fkey"
      columns: ["credit_note_id"]
isOneToOne: false
      referencedRelation: "credit_notes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "credit_note_items_invoice_item_id_fkey"
      columns: ["invoice_item_id"]
isOneToOne: false
      referencedRelation: "invoice_items"
      referencedColumns: ["id"]
    }
                  ]
                },"credit_notes": {
                  Row: {
                    "business_id": string,"business_snapshot": NonNullable<Json>,"created_at": string,"credit_date": string,"credit_note_number": string,"currency": string,"customer_snapshot": NonNullable<Json>,"discount_bp": number,"discount_minor": number,"gst_registered": boolean,"id": string,"idempotency_key": string,"invoice_id": string,"invoice_number": string,"reason": string,"subtotal_minor": number,"tax_minor": number,"tax_rate_bp": number,"total_minor": number
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"business_snapshot": NonNullable<Json>,"created_at"?: string,"credit_date"?: string,"credit_note_number": string,"currency": string,"customer_snapshot": NonNullable<Json>,"discount_bp": number,"discount_minor": number,"gst_registered": boolean,"id"?: string,"idempotency_key": string,"invoice_id": string,"invoice_number": string,"reason": string,"subtotal_minor": number,"tax_minor": number,"tax_rate_bp": number,"total_minor": number
                  }
                  Update: {
                    "business_id"?: string,"business_snapshot"?: NonNullable<Json>,"created_at"?: string,"credit_date"?: string,"credit_note_number"?: string,"currency"?: string,"customer_snapshot"?: NonNullable<Json>,"discount_bp"?: number,"discount_minor"?: number,"gst_registered"?: boolean,"id"?: string,"idempotency_key"?: string,"invoice_id"?: string,"invoice_number"?: string,"reason"?: string,"subtotal_minor"?: number,"tax_minor"?: number,"tax_rate_bp"?: number,"total_minor"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "credit_notes_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "credit_notes_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "invoice_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "credit_notes_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id"]
    }
                  ]
                },"customers": {
                  Row: {
                    "archived_at": string | null,"billing_address": string | null,"business_id": string,"company_name": string | null,"created_at": string,"email": string | null,"id": string,"name": string,"notes": string | null,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"billing_address"?: string | null,"business_id": string,"company_name"?: string | null,"created_at"?: string,"email"?: string | null,"id"?: string,"name": string,"notes"?: string | null,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"billing_address"?: string | null,"business_id"?: string,"company_name"?: string | null,"created_at"?: string,"email"?: string | null,"id"?: string,"name"?: string,"notes"?: string | null,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"email_delivery_events": {
                  Row: {
                    "business_id": string,"created_at": string,"detail": string | null,"id": string,"invoice_email_event_id": string | null,"kind": string,"occurred_at": string,"provider_event_id": string,"provider_message_id": string,"quote_email_event_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"detail"?: string | null,"id"?: string,"invoice_email_event_id"?: string | null,"kind": string,"occurred_at": string,"provider_event_id": string,"provider_message_id": string,"quote_email_event_id"?: string | null
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"detail"?: string | null,"id"?: string,"invoice_email_event_id"?: string | null,"kind"?: string,"occurred_at"?: string,"provider_event_id"?: string,"provider_message_id"?: string,"quote_email_event_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_delivery_events_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_delivery_events_invoice_email_event_id_fkey"
      columns: ["invoice_email_event_id"]
isOneToOne: false
      referencedRelation: "invoice_email_events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_delivery_events_quote_email_event_id_fkey"
      columns: ["quote_email_event_id"]
isOneToOne: false
      referencedRelation: "quote_email_events"
      referencedColumns: ["id"]
    }
                  ]
                },"invoice_email_events": {
                  Row: {
                    "business_id": string,"created_at": string,"error_message": string | null,"id": string,"idempotency_key": string,"invoice_id": string,"message": string | null,"provider_message_id": string | null,"recipient_email": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"error_message"?: string | null,"id"?: string,"idempotency_key": string,"invoice_id": string,"message"?: string | null,"provider_message_id"?: string | null,"recipient_email": string,"status"?: string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"error_message"?: string | null,"id"?: string,"idempotency_key"?: string,"invoice_id"?: string,"message"?: string | null,"provider_message_id"?: string | null,"recipient_email"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_email_events_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_email_events_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "invoice_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_email_events_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id"]
    }
                  ]
                },"invoice_items": {
                  Row: {
                    "description": string,"id": string,"invoice_id": string,"line_total_minor": number,"quantity": number,"sort_order": number,"unit_price_minor": number
                  }
                  ComputedFields: never
                  Insert: {
                    "description": string,"id"?: string,"invoice_id": string,"line_total_minor"?: number,"quantity": number,"sort_order"?: number,"unit_price_minor": number
                  }
                  Update: {
                    "description"?: string,"id"?: string,"invoice_id"?: string,"line_total_minor"?: number,"quantity"?: number,"sort_order"?: number,"unit_price_minor"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_items_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "invoice_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_items_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id"]
    }
                  ]
                },"invoices": {
                  Row: {
                    "amount_paid_minor": number,"business_id": string,"business_snapshot": Json | null,"cancelled_at": string | null,"created_at": string,"credited_minor": number,"currency": string,"customer_id": string,"customer_snapshot": Json | null,"delivery_status": string,"discount_bp": number,"discount_minor": number,"due_date": string,"gst_registered": boolean,"id": string,"invoice_number": string | null,"issue_date": string,"issued_at": string | null,"lifecycle_status": string,"notes": string | null,"payment_instructions": string | null,"subtotal_minor": number,"tax_minor": number,"tax_rate_bp": number,"total_minor": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paid_minor"?: number,"business_id": string,"business_snapshot"?: Json | null,"cancelled_at"?: string | null,"created_at"?: string,"credited_minor"?: number,"currency"?: string,"customer_id": string,"customer_snapshot"?: Json | null,"delivery_status"?: string,"discount_bp"?: number,"discount_minor"?: number,"due_date"?: string,"gst_registered"?: boolean,"id"?: string,"invoice_number"?: string | null,"issue_date"?: string,"issued_at"?: string | null,"lifecycle_status"?: string,"notes"?: string | null,"payment_instructions"?: string | null,"subtotal_minor"?: number,"tax_minor"?: number,"tax_rate_bp"?: number,"total_minor"?: number,"updated_at"?: string
                  }
                  Update: {
                    "amount_paid_minor"?: number,"business_id"?: string,"business_snapshot"?: Json | null,"cancelled_at"?: string | null,"created_at"?: string,"credited_minor"?: number,"currency"?: string,"customer_id"?: string,"customer_snapshot"?: Json | null,"delivery_status"?: string,"discount_bp"?: number,"discount_minor"?: number,"due_date"?: string,"gst_registered"?: boolean,"id"?: string,"invoice_number"?: string | null,"issue_date"?: string,"issued_at"?: string | null,"lifecycle_status"?: string,"notes"?: string | null,"payment_instructions"?: string | null,"subtotal_minor"?: number,"tax_minor"?: number,"tax_rate_bp"?: number,"total_minor"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount_minor": number,"created_at": string,"id": string,"idempotency_key": string | null,"invoice_id": string,"notes": string | null,"payment_date": string,"payment_method": string,"reference": string | null,"reversal_reason": string | null,"reversed_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"created_at"?: string,"id"?: string,"idempotency_key"?: string | null,"invoice_id": string,"notes"?: string | null,"payment_date": string,"payment_method": string,"reference"?: string | null,"reversal_reason"?: string | null,"reversed_at"?: string | null
                  }
                  Update: {
                    "amount_minor"?: number,"created_at"?: string,"id"?: string,"idempotency_key"?: string | null,"invoice_id"?: string,"notes"?: string | null,"payment_date"?: string,"payment_method"?: string,"reference"?: string | null,"reversal_reason"?: string | null,"reversed_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "invoice_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_invoice_id_fkey"
      columns: ["invoice_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email": string | null,"full_name": string | null,"id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string | null,"full_name"?: string | null,"id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string | null,"full_name"?: string | null,"id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"quote_email_events": {
                  Row: {
                    "business_id": string,"created_at": string,"error_message": string | null,"id": string,"idempotency_key": string,"message": string | null,"provider_message_id": string | null,"quote_id": string,"recipient_email": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"error_message"?: string | null,"id"?: string,"idempotency_key": string,"message"?: string | null,"provider_message_id"?: string | null,"quote_id": string,"recipient_email": string,"status"?: string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"error_message"?: string | null,"id"?: string,"idempotency_key"?: string,"message"?: string | null,"provider_message_id"?: string | null,"quote_id"?: string,"recipient_email"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "quote_email_events_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quote_email_events_quote_id_fkey"
      columns: ["quote_id"]
isOneToOne: false
      referencedRelation: "quote_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quote_email_events_quote_id_fkey"
      columns: ["quote_id"]
isOneToOne: false
      referencedRelation: "quotes"
      referencedColumns: ["id"]
    }
                  ]
                },"quote_items": {
                  Row: {
                    "description": string,"id": string,"line_total_minor": number,"quantity": number,"quote_id": string,"sort_order": number,"unit_price_minor": number
                  }
                  ComputedFields: never
                  Insert: {
                    "description": string,"id"?: string,"line_total_minor"?: number,"quantity": number,"quote_id": string,"sort_order"?: number,"unit_price_minor": number
                  }
                  Update: {
                    "description"?: string,"id"?: string,"line_total_minor"?: number,"quantity"?: number,"quote_id"?: string,"sort_order"?: number,"unit_price_minor"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "quote_items_quote_id_fkey"
      columns: ["quote_id"]
isOneToOne: false
      referencedRelation: "quote_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quote_items_quote_id_fkey"
      columns: ["quote_id"]
isOneToOne: false
      referencedRelation: "quotes"
      referencedColumns: ["id"]
    }
                  ]
                },"quotes": {
                  Row: {
                    "business_id": string,"business_snapshot": Json | null,"converted_invoice_id": string | null,"created_at": string,"currency": string,"customer_id": string,"customer_snapshot": Json | null,"decided_at": string | null,"delivery_status": string,"discount_bp": number,"discount_minor": number,"expiry_date": string,"gst_registered": boolean,"id": string,"issue_date": string,"issued_at": string | null,"kind": string,"notes": string | null,"quote_number": string | null,"status": string,"subtotal_minor": number,"tax_minor": number,"tax_rate_bp": number,"total_minor": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"business_snapshot"?: Json | null,"converted_invoice_id"?: string | null,"created_at"?: string,"currency"?: string,"customer_id": string,"customer_snapshot"?: Json | null,"decided_at"?: string | null,"delivery_status"?: string,"discount_bp"?: number,"discount_minor"?: number,"expiry_date"?: string,"gst_registered"?: boolean,"id"?: string,"issue_date"?: string,"issued_at"?: string | null,"kind"?: string,"notes"?: string | null,"quote_number"?: string | null,"status"?: string,"subtotal_minor"?: number,"tax_minor"?: number,"tax_rate_bp"?: number,"total_minor"?: number,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"business_snapshot"?: Json | null,"converted_invoice_id"?: string | null,"created_at"?: string,"currency"?: string,"customer_id"?: string,"customer_snapshot"?: Json | null,"decided_at"?: string | null,"delivery_status"?: string,"discount_bp"?: number,"discount_minor"?: number,"expiry_date"?: string,"gst_registered"?: boolean,"id"?: string,"issue_date"?: string,"issued_at"?: string | null,"kind"?: string,"notes"?: string | null,"quote_number"?: string | null,"status"?: string,"subtotal_minor"?: number,"tax_minor"?: number,"tax_rate_bp"?: number,"total_minor"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "quotes_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quotes_converted_invoice_id_fkey"
      columns: ["converted_invoice_id"]
isOneToOne: true
      referencedRelation: "invoice_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quotes_converted_invoice_id_fkey"
      columns: ["converted_invoice_id"]
isOneToOne: true
      referencedRelation: "invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quotes_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "invoice_summaries": {
                  Row: {
                    "amount_paid_minor": number,"business_id": string,"business_snapshot": Json | null,"cancelled_at": string | null,"created_at": string,"credited_minor": number,"currency": string,"customer_id": string,"customer_name": string,"customer_snapshot": Json | null,"delivery_status": string,"discount_bp": number,"discount_minor": number,"display_status": string | null,"due_date": string,"gst_registered": boolean,"id": string,"invoice_number": string | null,"issue_date": string,"issued_at": string | null,"lifecycle_status": string,"notes": string | null,"outstanding_minor": number | null,"payment_instructions": string | null,"subtotal_minor": number,"tax_minor": number,"tax_rate_bp": number,"total_minor": number,"updated_at": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "invoices_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    }
                  ]
                },"quote_summaries": {
                  Row: {
                    "business_id": string,"business_snapshot": Json | null,"converted_invoice_id": string | null,"created_at": string,"currency": string,"customer_id": string,"customer_name": string,"customer_snapshot": Json | null,"decided_at": string | null,"delivery_status": string,"discount_bp": number,"discount_minor": number,"display_status": string | null,"expiry_date": string,"gst_registered": boolean,"id": string,"issue_date": string,"issued_at": string | null,"kind": string,"notes": string | null,"quote_number": string | null,"status": string,"subtotal_minor": number,"tax_minor": number,"tax_rate_bp": number,"total_minor": number,"updated_at": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "quotes_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quotes_converted_invoice_id_fkey"
      columns: ["converted_invoice_id"]
isOneToOne: true
      referencedRelation: "invoice_summaries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quotes_converted_invoice_id_fkey"
      columns: ["converted_invoice_id"]
isOneToOne: true
      referencedRelation: "invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quotes_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "cancel_invoice":
{ Args: { "p_invoice_id": string }; Returns: {
              "amount_paid_minor": number,
"business_id": string,
"business_snapshot": Json | null,
"cancelled_at": string | null,
"created_at": string,
"credited_minor": number,
"currency": string,
"customer_id": string,
"customer_snapshot": Json | null,
"delivery_status": string,
"discount_bp": number,
"discount_minor": number,
"due_date": string,
"gst_registered": boolean,
"id": string,
"invoice_number": string | null,
"issue_date": string,
"issued_at": string | null,
"lifecycle_status": string,
"notes": string | null,
"payment_instructions": string | null,
"subtotal_minor": number,
"tax_minor": number,
"tax_rate_bp": number,
"total_minor": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "invoices"
        isOneToOne: true
        isSetofReturn: false
      } },
"convert_quote_to_invoice":
{ Args: { "p_quote_id": string }; Returns: {
              "amount_paid_minor": number,
"business_id": string,
"business_snapshot": Json | null,
"cancelled_at": string | null,
"created_at": string,
"credited_minor": number,
"currency": string,
"customer_id": string,
"customer_snapshot": Json | null,
"delivery_status": string,
"discount_bp": number,
"discount_minor": number,
"due_date": string,
"gst_registered": boolean,
"id": string,
"invoice_number": string | null,
"issue_date": string,
"issued_at": string | null,
"lifecycle_status": string,
"notes": string | null,
"payment_instructions": string | null,
"subtotal_minor": number,
"tax_minor": number,
"tax_rate_bp": number,
"total_minor": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "invoices"
        isOneToOne: true
        isSetofReturn: false
      } },
"dashboard_metrics":
{ Args: { "p_from"?: string,"p_to"?: string }; Returns: {
              "invoiced_count": number,"invoiced_minor": number,"outstanding_count": number,"outstanding_minor": number,"overdue_count": number,"overdue_minor": number,"received_minor": number
            }[]
                           },
"decide_quote":
{ Args: { "p_decision": string,"p_quote_id": string }; Returns: {
              "business_id": string,
"business_snapshot": Json | null,
"converted_invoice_id": string | null,
"created_at": string,
"currency": string,
"customer_id": string,
"customer_snapshot": Json | null,
"decided_at": string | null,
"delivery_status": string,
"discount_bp": number,
"discount_minor": number,
"expiry_date": string,
"gst_registered": boolean,
"id": string,
"issue_date": string,
"issued_at": string | null,
"kind": string,
"notes": string | null,
"quote_number": string | null,
"status": string,
"subtotal_minor": number,
"tax_minor": number,
"tax_rate_bp": number,
"total_minor": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "quotes"
        isOneToOne: true
        isSetofReturn: false
      } },
"finish_invoice_send":
{ Args: { "p_error"?: string,"p_event_id": string,"p_provider_message_id"?: string,"p_status": string }; Returns: undefined
                           },
"finish_quote_send":
{ Args: { "p_error"?: string,"p_event_id": string,"p_provider_message_id"?: string,"p_status": string }; Returns: undefined
                           },
"is_business_owner":
{ Args: { "p_business_id": string }; Returns: boolean
                           },
"is_invoice_owner":
{ Args: { "p_invoice_id": string }; Returns: boolean
                           },
"is_quote_owner":
{ Args: { "p_quote_id": string }; Returns: boolean
                           },
"issue_credit_note":
{ Args: { "p_credit_all"?: boolean,"p_idempotency_key": string,"p_invoice_id": string,"p_items"?: Json,"p_reason": string }; Returns: {
              "business_id": string,
"business_snapshot": NonNullable<Json>,
"created_at": string,
"credit_date": string,
"credit_note_number": string,
"currency": string,
"customer_snapshot": NonNullable<Json>,
"discount_bp": number,
"discount_minor": number,
"gst_registered": boolean,
"id": string,
"idempotency_key": string,
"invoice_id": string,
"invoice_number": string,
"reason": string,
"subtotal_minor": number,
"tax_minor": number,
"tax_rate_bp": number,
"total_minor": number
            }
                          SetofOptions: {
        from: "*"
        to: "credit_notes"
        isOneToOne: true
        isSetofReturn: false
      } },
"issue_invoice":
{ Args: { "p_invoice_id": string }; Returns: {
              "amount_paid_minor": number,
"business_id": string,
"business_snapshot": Json | null,
"cancelled_at": string | null,
"created_at": string,
"credited_minor": number,
"currency": string,
"customer_id": string,
"customer_snapshot": Json | null,
"delivery_status": string,
"discount_bp": number,
"discount_minor": number,
"due_date": string,
"gst_registered": boolean,
"id": string,
"invoice_number": string | null,
"issue_date": string,
"issued_at": string | null,
"lifecycle_status": string,
"notes": string | null,
"payment_instructions": string | null,
"subtotal_minor": number,
"tax_minor": number,
"tax_rate_bp": number,
"total_minor": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "invoices"
        isOneToOne: true
        isSetofReturn: false
      } },
"issue_quote":
{ Args: { "p_quote_id": string }; Returns: {
              "business_id": string,
"business_snapshot": Json | null,
"converted_invoice_id": string | null,
"created_at": string,
"currency": string,
"customer_id": string,
"customer_snapshot": Json | null,
"decided_at": string | null,
"delivery_status": string,
"discount_bp": number,
"discount_minor": number,
"expiry_date": string,
"gst_registered": boolean,
"id": string,
"issue_date": string,
"issued_at": string | null,
"kind": string,
"notes": string | null,
"quote_number": string | null,
"status": string,
"subtotal_minor": number,
"tax_minor": number,
"tax_rate_bp": number,
"total_minor": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "quotes"
        isOneToOne: true
        isSetofReturn: false
      } },
"logo_path_owner":
{ Args: { "p_name": string }; Returns: boolean
                           },
"nz_today":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"recalc_draft_quote_totals":
{ Args: { "p_quote_id": string }; Returns: undefined
                           },
"recalc_draft_totals":
{ Args: { "p_invoice_id": string }; Returns: undefined
                           },
"recent_email_count":
{ Args: { "p_business_id": string }; Returns: number
                           },
"record_email_delivery_event":
{ Args: { "p_detail"?: string,"p_kind": string,"p_occurred_at": string,"p_provider_event_id": string,"p_provider_message_id": string }; Returns: string
                           },
"record_payment":
{ Args: { "p_amount_minor": number,"p_idempotency_key"?: string,"p_invoice_id": string,"p_notes"?: string,"p_payment_date": string,"p_payment_method": string,"p_reference"?: string }; Returns: {
              "amount_minor": number,
"created_at": string,
"id": string,
"idempotency_key": string | null,
"invoice_id": string,
"notes": string | null,
"payment_date": string,
"payment_method": string,
"reference": string | null,
"reversal_reason": string | null,
"reversed_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "payments"
        isOneToOne: true
        isSetofReturn: false
      } },
"request_invoice_send":
{ Args: { "p_idempotency_key": string,"p_invoice_id": string,"p_message"?: string,"p_recipient": string }; Returns: {
              "created": boolean,"event_id": string,"status": string
            }[]
                           },
"request_quote_send":
{ Args: { "p_idempotency_key": string,"p_message"?: string,"p_quote_id": string,"p_recipient": string }; Returns: {
              "created": boolean,"event_id": string,"status": string
            }[]
                           },
"reverse_payment":
{ Args: { "p_payment_id": string,"p_reason"?: string }; Returns: {
              "amount_minor": number,
"created_at": string,
"id": string,
"idempotency_key": string | null,
"invoice_id": string,
"notes": string | null,
"payment_date": string,
"payment_method": string,
"reference": string | null,
"reversal_reason": string | null,
"reversed_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "payments"
        isOneToOne: true
        isSetofReturn: false
      } },
"round_half_up":
{ Args: { "x": number }; Returns: number
                           },
"save_draft_invoice":
{ Args: { "p_customer_id": string,"p_discount_bp": number,"p_due_date": string,"p_invoice_id": string,"p_issue_date": string,"p_items": Json,"p_notes": string,"p_payment_instructions": string }; Returns: {
              "amount_paid_minor": number,
"business_id": string,
"business_snapshot": Json | null,
"cancelled_at": string | null,
"created_at": string,
"credited_minor": number,
"currency": string,
"customer_id": string,
"customer_snapshot": Json | null,
"delivery_status": string,
"discount_bp": number,
"discount_minor": number,
"due_date": string,
"gst_registered": boolean,
"id": string,
"invoice_number": string | null,
"issue_date": string,
"issued_at": string | null,
"lifecycle_status": string,
"notes": string | null,
"payment_instructions": string | null,
"subtotal_minor": number,
"tax_minor": number,
"tax_rate_bp": number,
"total_minor": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "invoices"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_draft_quote":
{ Args: { "p_customer_id": string,"p_discount_bp": number,"p_expiry_date": string,"p_issue_date": string,"p_items": Json,"p_kind": string,"p_notes": string,"p_quote_id": string }; Returns: {
              "business_id": string,
"business_snapshot": Json | null,
"converted_invoice_id": string | null,
"created_at": string,
"currency": string,
"customer_id": string,
"customer_snapshot": Json | null,
"decided_at": string | null,
"delivery_status": string,
"discount_bp": number,
"discount_minor": number,
"expiry_date": string,
"gst_registered": boolean,
"id": string,
"issue_date": string,
"issued_at": string | null,
"kind": string,
"notes": string | null,
"quote_number": string | null,
"status": string,
"subtotal_minor": number,
"tax_minor": number,
"tax_rate_bp": number,
"total_minor": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "quotes"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
