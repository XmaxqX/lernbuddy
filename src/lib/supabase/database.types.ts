
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "billing_customers": {
                  Row: {
                    "created_at": string,"stripe_customer_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"stripe_customer_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"stripe_customer_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"chat_messages": {
                  Row: {
                    "attachments": NonNullable<Json>,"citations": NonNullable<Json>,"content": string,"created_at": string,"id": string,"mode": Database["public"]['Enums']["learning_mode"],"role": string,"thread_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attachments"?: NonNullable<Json>,"citations"?: NonNullable<Json>,"content": string,"created_at"?: string,"id"?: string,"mode"?: Database["public"]['Enums']["learning_mode"],"role": string,"thread_id": string,"user_id": string
                  }
                  Update: {
                    "attachments"?: NonNullable<Json>,"citations"?: NonNullable<Json>,"content"?: string,"created_at"?: string,"id"?: string,"mode"?: Database["public"]['Enums']["learning_mode"],"role"?: string,"thread_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chat_messages_thread_id_user_id_fkey"
      columns: ["thread_id","user_id"]
isOneToOne: false
      referencedRelation: "chat_threads"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"chat_threads": {
                  Row: {
                    "created_at": string,"document_ids": (string)[],"id": string,"last_message_at": string,"mode": Database["public"]['Enums']["learning_mode"],"noted_until": string | null,"subject_id": string | null,"title": string,"topic": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"document_ids"?: (string)[],"id"?: string,"last_message_at"?: string,"mode"?: Database["public"]['Enums']["learning_mode"],"noted_until"?: string | null,"subject_id"?: string | null,"title"?: string,"topic"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"document_ids"?: (string)[],"id"?: string,"last_message_at"?: string,"mode"?: Database["public"]['Enums']["learning_mode"],"noted_until"?: string | null,"subject_id"?: string | null,"title"?: string,"topic"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chat_threads_subject_id_user_id_fkey"
      columns: ["subject_id","user_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"credit_ledger": {
                  Row: {
                    "created_at": string,"created_by": string | null,"delta": number,"id": number,"idempotency_key": string | null,"note": string | null,"reason": Database["public"]['Enums']["credit_reason"],"user_id": string,"voice_session_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"delta": number,"id"?: never,"idempotency_key"?: string | null,"note"?: string | null,"reason": Database["public"]['Enums']["credit_reason"],"user_id": string,"voice_session_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"delta"?: number,"id"?: never,"idempotency_key"?: string | null,"note"?: string | null,"reason"?: Database["public"]['Enums']["credit_reason"],"user_id"?: string,"voice_session_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "credit_ledger_voice_session_id_user_id_fkey"
      columns: ["voice_session_id","user_id"]
isOneToOne: false
      referencedRelation: "voice_sessions"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"document_chunks": {
                  Row: {
                    "chunk_index": number,"content": string,"document_id": string,"embedding": string | null,"fts": unknown,"heading": string | null,"id": number,"page_end": number | null,"page_start": number | null,"token_count": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chunk_index": number,"content": string,"document_id": string,"embedding"?: string | null,"fts"?: never,"heading"?: string | null,"id"?: never,"page_end"?: number | null,"page_start"?: number | null,"token_count"?: number,"user_id": string
                  }
                  Update: {
                    "chunk_index"?: number,"content"?: string,"document_id"?: string,"embedding"?: string | null,"fts"?: never,"heading"?: string | null,"id"?: never,"page_end"?: number | null,"page_start"?: number | null,"token_count"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_chunks_document_id_user_id_fkey"
      columns: ["document_id","user_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "chunk_count": number,"created_at": string,"error_code": string | null,"id": string,"mime_type": string,"name": string,"page_count": number | null,"processed_at": string | null,"read_pages": NonNullable<Json>,"size_bytes": number,"status": Database["public"]['Enums']["document_status"],"storage_path": string,"subject_id": string | null,"summary": string | null,"topic": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chunk_count"?: number,"created_at"?: string,"error_code"?: string | null,"id"?: string,"mime_type": string,"name": string,"page_count"?: number | null,"processed_at"?: string | null,"read_pages"?: NonNullable<Json>,"size_bytes": number,"status"?: Database["public"]['Enums']["document_status"],"storage_path": string,"subject_id"?: string | null,"summary"?: string | null,"topic"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "chunk_count"?: number,"created_at"?: string,"error_code"?: string | null,"id"?: string,"mime_type"?: string,"name"?: string,"page_count"?: number | null,"processed_at"?: string | null,"read_pages"?: NonNullable<Json>,"size_bytes"?: number,"status"?: Database["public"]['Enums']["document_status"],"storage_path"?: string,"subject_id"?: string | null,"summary"?: string | null,"topic"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_subject_id_user_id_fkey"
      columns: ["subject_id","user_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"exams": {
                  Row: {
                    "created_at": string,"exam_date": string,"id": string,"subject_id": string | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"exam_date": string,"id"?: string,"subject_id"?: string | null,"title": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"exam_date"?: string,"id"?: string,"subject_id"?: string | null,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "exams_subject_id_user_id_fkey"
      columns: ["subject_id","user_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"flashcard_reviews": {
                  Row: {
                    "flashcard_id": string,"id": number,"knew_it": boolean,"reviewed_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "flashcard_id": string,"id"?: never,"knew_it": boolean,"reviewed_at"?: string,"user_id": string
                  }
                  Update: {
                    "flashcard_id"?: string,"id"?: never,"knew_it"?: boolean,"reviewed_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "flashcard_reviews_flashcard_id_user_id_fkey"
      columns: ["flashcard_id","user_id"]
isOneToOne: false
      referencedRelation: "flashcards"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"flashcards": {
                  Row: {
                    "answer": string,"box": number,"created_at": string,"due_at": string,"edited_at": string | null,"id": string,"question": string,"question_key": string | null,"subject_id": string | null,"summary_id": string | null,"topic": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answer": string,"box"?: number,"created_at"?: string,"due_at"?: string,"edited_at"?: string | null,"id"?: string,"question": string,"question_key"?: never,"subject_id"?: string | null,"summary_id"?: string | null,"topic": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "answer"?: string,"box"?: number,"created_at"?: string,"due_at"?: string,"edited_at"?: string | null,"id"?: string,"question"?: string,"question_key"?: never,"subject_id"?: string | null,"summary_id"?: string | null,"topic"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "flashcards_subject_id_user_id_fkey"
      columns: ["subject_id","user_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "flashcards_summary_id_fkey"
      columns: ["summary_id"]
isOneToOne: false
      referencedRelation: "session_summaries"
      referencedColumns: ["id"]
    }
                  ]
                },"jobs": {
                  Row: {
                    "attempts": number,"created_at": string,"finished_at": string | null,"id": number,"kind": string,"last_error": string | null,"locked_at": string | null,"max_attempts": number,"payload": NonNullable<Json>,"ref_id": string,"run_after": string,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"finished_at"?: string | null,"id"?: never,"kind": string,"last_error"?: string | null,"locked_at"?: string | null,"max_attempts"?: number,"payload"?: NonNullable<Json>,"ref_id": string,"run_after"?: string,"status"?: string,"user_id": string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"finished_at"?: string | null,"id"?: never,"kind"?: string,"last_error"?: string | null,"locked_at"?: string | null,"max_attempts"?: number,"payload"?: NonNullable<Json>,"ref_id"?: string,"run_after"?: string,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "coach_snooze": NonNullable<Json>,"consent_at": string | null,"created_at": string,"display_name": string | null,"human_checked_at": string | null,"id": string,"knowledge_summary": string,"learning_goal": string | null,"onboarded_at": string | null,"preferred_mode": Database["public"]['Enums']["learning_mode"],"school_level": string | null,"timezone": string,"tutor_language": string,"ui_language": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "coach_snooze"?: NonNullable<Json>,"consent_at"?: string | null,"created_at"?: string,"display_name"?: string | null,"human_checked_at"?: string | null,"id": string,"knowledge_summary"?: string,"learning_goal"?: string | null,"onboarded_at"?: string | null,"preferred_mode"?: Database["public"]['Enums']["learning_mode"],"school_level"?: string | null,"timezone"?: string,"tutor_language"?: string,"ui_language"?: string,"updated_at"?: string
                  }
                  Update: {
                    "coach_snooze"?: NonNullable<Json>,"consent_at"?: string | null,"created_at"?: string,"display_name"?: string | null,"human_checked_at"?: string | null,"id"?: string,"knowledge_summary"?: string,"learning_goal"?: string | null,"onboarded_at"?: string | null,"preferred_mode"?: Database["public"]['Enums']["learning_mode"],"school_level"?: string | null,"timezone"?: string,"tutor_language"?: string,"ui_language"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"purchases": {
                  Row: {
                    "amount_cents": number,"created_at": string,"credits": number,"currency": string,"early_start_at": string,"id": string,"order_number": string,"paid_at": string | null,"refunded_credits": number,"status": string,"stripe_payment_intent_id": string | null,"stripe_session_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"credits": number,"currency"?: string,"early_start_at"?: string,"id"?: string,"order_number"?: string,"paid_at"?: string | null,"refunded_credits"?: number,"status"?: string,"stripe_payment_intent_id"?: string | null,"stripe_session_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"credits"?: number,"currency"?: string,"early_start_at"?: string,"id"?: string,"order_number"?: string,"paid_at"?: string | null,"refunded_credits"?: number,"status"?: string,"stripe_payment_intent_id"?: string | null,"stripe_session_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"quiz_answers": {
                  Row: {
                    "correct": boolean,"created_at": string,"id": number,"question": string,"thread_id": string,"topic": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "correct": boolean,"created_at"?: string,"id"?: never,"question": string,"thread_id": string,"topic": string,"user_id": string
                  }
                  Update: {
                    "correct"?: boolean,"created_at"?: string,"id"?: never,"question"?: string,"thread_id"?: string,"topic"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "quiz_answers_thread_id_user_id_fkey"
      columns: ["thread_id","user_id"]
isOneToOne: false
      referencedRelation: "chat_threads"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"rate_limit_hits": {
                  Row: {
                    "at": string,"key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"key": string
                  }
                  Update: {
                    "at"?: string,"key"?: string
                  }
                  Relationships: [
                    
                  ]
                },"session_summaries": {
                  Row: {
                    "created_at": string,"id": string,"kind": Database["public"]['Enums']["session_kind"],"next_step": string | null,"progress": NonNullable<Json>,"source_id": string,"status": string,"summary": string | null,"title": string | null,"topics": (string)[],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["session_kind"],"next_step"?: string | null,"progress"?: NonNullable<Json>,"source_id": string,"status"?: string,"summary"?: string | null,"title"?: string | null,"topics"?: (string)[],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["session_kind"],"next_step"?: string | null,"progress"?: NonNullable<Json>,"source_id"?: string,"status"?: string,"summary"?: string | null,"title"?: string | null,"topics"?: (string)[],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"study_notes": {
                  Row: {
                    "content": string,"created_at": string,"edited_at": string | null,"example": string | null,"id": string,"occurrences": number,"resolved": boolean,"subject_id": string | null,"summary_id": string | null,"topic": string,"type": Database["public"]['Enums']["note_type"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content": string,"created_at"?: string,"edited_at"?: string | null,"example"?: string | null,"id"?: string,"occurrences"?: number,"resolved"?: boolean,"subject_id"?: string | null,"summary_id"?: string | null,"topic": string,"type": Database["public"]['Enums']["note_type"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "content"?: string,"created_at"?: string,"edited_at"?: string | null,"example"?: string | null,"id"?: string,"occurrences"?: number,"resolved"?: boolean,"subject_id"?: string | null,"summary_id"?: string | null,"topic"?: string,"type"?: Database["public"]['Enums']["note_type"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "study_notes_subject_id_user_id_fkey"
      columns: ["subject_id","user_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "study_notes_summary_id_fkey"
      columns: ["summary_id"]
isOneToOne: false
      referencedRelation: "session_summaries"
      referencedColumns: ["id"]
    }
                  ]
                },"study_plan_items": {
                  Row: {
                    "created_at": string,"exam_id": string | null,"id": string,"origin": string,"planned_at": string | null,"reason": string | null,"status": Database["public"]['Enums']["plan_status"],"subject_id": string | null,"topic": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"exam_id"?: string | null,"id"?: string,"origin"?: string,"planned_at"?: string | null,"reason"?: string | null,"status"?: Database["public"]['Enums']["plan_status"],"subject_id"?: string | null,"topic": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"exam_id"?: string | null,"id"?: string,"origin"?: string,"planned_at"?: string | null,"reason"?: string | null,"status"?: Database["public"]['Enums']["plan_status"],"subject_id"?: string | null,"topic"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "study_plan_items_exam_id_user_id_fkey"
      columns: ["exam_id","user_id"]
isOneToOne: false
      referencedRelation: "exams"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "study_plan_items_subject_id_user_id_fkey"
      columns: ["subject_id","user_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"subjects": {
                  Row: {
                    "color": string,"created_at": string,"id": string,"name": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"created_at"?: string,"id"?: string,"name": string,"user_id": string
                  }
                  Update: {
                    "color"?: string,"created_at"?: string,"id"?: string,"name"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"topic_mastery": {
                  Row: {
                    "correct_count": number,"created_at": string,"id": string,"incorrect_count": number,"last_practiced_at": string,"previous_score": number | null,"score": number,"session_count": number,"subject_id": string | null,"topic": string,"topic_key": string | null,"trend": Database["public"]['Enums']["mastery_trend"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "correct_count"?: number,"created_at"?: string,"id"?: string,"incorrect_count"?: number,"last_practiced_at"?: string,"previous_score"?: number | null,"score"?: number,"session_count"?: number,"subject_id"?: string | null,"topic": string,"topic_key"?: never,"trend"?: Database["public"]['Enums']["mastery_trend"],"user_id": string
                  }
                  Update: {
                    "correct_count"?: number,"created_at"?: string,"id"?: string,"incorrect_count"?: number,"last_practiced_at"?: string,"previous_score"?: number | null,"score"?: number,"session_count"?: number,"subject_id"?: string | null,"topic"?: string,"topic_key"?: never,"trend"?: Database["public"]['Enums']["mastery_trend"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "topic_mastery_subject_id_user_id_fkey"
      columns: ["subject_id","user_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"transcripts": {
                  Row: {
                    "content": string,"created_at": string,"id": number,"role": string,"seq": number,"user_id": string,"voice_session_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content": string,"created_at"?: string,"id"?: never,"role": string,"seq": number,"user_id": string,"voice_session_id": string
                  }
                  Update: {
                    "content"?: string,"created_at"?: string,"id"?: never,"role"?: string,"seq"?: number,"user_id"?: string,"voice_session_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "transcripts_voice_session_id_user_id_fkey"
      columns: ["voice_session_id","user_id"]
isOneToOne: false
      referencedRelation: "voice_sessions"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"usage_events": {
                  Row: {
                    "audio_in_seconds": number,"audio_out_seconds": number,"created_at": string,"est_cost_usd": number,"id": number,"input_tokens": number,"kind": string,"model": string | null,"output_tokens": number,"provider": string,"ref_id": string | null,"user_id": string | null,"voice_seconds": number
                  }
                  ComputedFields: never
                  Insert: {
                    "audio_in_seconds"?: number,"audio_out_seconds"?: number,"created_at"?: string,"est_cost_usd"?: number,"id"?: never,"input_tokens"?: number,"kind": string,"model"?: string | null,"output_tokens"?: number,"provider": string,"ref_id"?: string | null,"user_id"?: string | null,"voice_seconds"?: number
                  }
                  Update: {
                    "audio_in_seconds"?: number,"audio_out_seconds"?: number,"created_at"?: string,"est_cost_usd"?: number,"id"?: never,"input_tokens"?: number,"kind"?: string,"model"?: string | null,"output_tokens"?: number,"provider"?: string,"ref_id"?: string | null,"user_id"?: string | null,"voice_seconds"?: number
                  }
                  Relationships: [
                    
                  ]
                },"voice_sessions": {
                  Row: {
                    "connected_seconds": number,"created_at": string,"credit_state": Database["public"]['Enums']["voice_credit_state"],"disconnected_at": string | null,"document_ids": (string)[],"end_reason": string | null,"ended_at": string | null,"id": string,"language": string,"last_heartbeat_at": string | null,"limit_seconds": number,"mode": Database["public"]['Enums']["learning_mode"],"provider": string,"provider_calls": NonNullable<Json>,"provider_conversation_id": string | null,"provider_conversation_ids": (string)[],"provider_seconds": number | null,"reconnect_count": number,"request_id": string,"resume_handle": string | null,"started_at": string | null,"status": Database["public"]['Enums']["voice_status"],"subject_id": string | null,"topic": string | null,"updated_at": string,"usage": NonNullable<Json>,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "connected_seconds"?: number,"created_at"?: string,"credit_state"?: Database["public"]['Enums']["voice_credit_state"],"disconnected_at"?: string | null,"document_ids"?: (string)[],"end_reason"?: string | null,"ended_at"?: string | null,"id"?: string,"language"?: string,"last_heartbeat_at"?: string | null,"limit_seconds"?: number,"mode"?: Database["public"]['Enums']["learning_mode"],"provider": string,"provider_calls"?: NonNullable<Json>,"provider_conversation_id"?: string | null,"provider_conversation_ids"?: (string)[],"provider_seconds"?: number | null,"reconnect_count"?: number,"request_id": string,"resume_handle"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["voice_status"],"subject_id"?: string | null,"topic"?: string | null,"updated_at"?: string,"usage"?: NonNullable<Json>,"user_id": string
                  }
                  Update: {
                    "connected_seconds"?: number,"created_at"?: string,"credit_state"?: Database["public"]['Enums']["voice_credit_state"],"disconnected_at"?: string | null,"document_ids"?: (string)[],"end_reason"?: string | null,"ended_at"?: string | null,"id"?: string,"language"?: string,"last_heartbeat_at"?: string | null,"limit_seconds"?: number,"mode"?: Database["public"]['Enums']["learning_mode"],"provider"?: string,"provider_calls"?: NonNullable<Json>,"provider_conversation_id"?: string | null,"provider_conversation_ids"?: (string)[],"provider_seconds"?: number | null,"reconnect_count"?: number,"request_id"?: string,"resume_handle"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["voice_status"],"subject_id"?: string | null,"topic"?: string | null,"updated_at"?: string,"usage"?: NonNullable<Json>,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "voice_sessions_subject_id_user_id_fkey"
      columns: ["subject_id","user_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"withdrawals": {
                  Row: {
                    "confirmed_at": string | null,"created_at": string,"credits": number | null,"email": string,"handled_at": string | null,"id": string,"name": string,"order_number": string,"purchase_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmed_at"?: string | null,"created_at"?: string,"credits"?: number | null,"email": string,"handled_at"?: string | null,"id"?: string,"name": string,"order_number": string,"purchase_id"?: string | null
                  }
                  Update: {
                    "confirmed_at"?: string | null,"created_at"?: string,"credits"?: number | null,"email"?: string,"handled_at"?: string | null,"id"?: string,"name"?: string,"order_number"?: string,"purchase_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "withdrawals_purchase_id_fkey"
      columns: ["purchase_id"]
isOneToOne: false
      referencedRelation: "purchases"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_find_students":
{ Args: { "p_email": string }; Returns: {
              "balance": number,"created_at": string,"display_name": string,"email": string,"id": string
            }[]
                           },
"commit_session_notes":
{ Args: { "p_changes": Json,"p_summary_id": string,"p_user_id": string }; Returns: boolean
                           },
"credit_balance":
{ Args: { "p_user_id": string }; Returns: number
                           },
"credits_add":
{ Args: { "p_amount": number,"p_created_by"?: string,"p_idempotency_key": string,"p_note"?: string,"p_reason": Database["public"]['Enums']["credit_reason"],"p_user_id": string }; Returns: number
                           },
"forgotten_uploads":
{ Args: { "p_before": string,"p_limit"?: number }; Returns: string[]
                           },
"jobs_claim":
{ Args: { "p_job_id"?: number,"p_limit"?: number,"p_now"?: string }; Returns: {
              "attempts": number,
"created_at": string,
"finished_at": string | null,
"id": number,
"kind": string,
"last_error": string | null,
"locked_at": string | null,
"max_attempts": number,
"payload": NonNullable<Json>,
"ref_id": string,
"run_after": string,
"status": string,
"user_id": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "jobs"
        isOneToOne: false
        isSetofReturn: true
      } },
"jobs_enqueue":
{ Args: { "p_kind": string,"p_payload"?: Json,"p_ref_id": string,"p_user_id": string }; Returns: number
                           },
"jobs_finish":
{ Args: { "p_error"?: string,"p_job_id": number,"p_now"?: string,"p_retry"?: boolean }; Returns: string
                           },
"open_session_summary":
{ Args: { "p_kind": Database["public"]['Enums']["session_kind"],"p_now"?: string,"p_source_id": string,"p_user_id": string }; Returns: {
              "created_at": string,
"id": string,
"kind": Database["public"]['Enums']["session_kind"],
"next_step": string | null,
"progress": NonNullable<Json>,
"source_id": string,
"status": string,
"summary": string | null,
"title": string | null,
"topics": (string)[],
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "session_summaries"
        isOneToOne: true
        isSetofReturn: false
      } },
"rate_limit_take":
{ Args: { "p_keys": (string)[],"p_limits": (number)[],"p_now"?: string,"p_window_seconds": number }; Returns: number
                           },
"review_flashcard":
{ Args: { "p_flashcard_id": string,"p_knew_it": boolean }; Returns: {
              "answer": string,
"box": number,
"created_at": string,
"due_at": string,
"edited_at": string | null,
"id": string,
"question": string,
"question_key": string | null,
"subject_id": string | null,
"summary_id": string | null,
"topic": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "flashcards"
        isOneToOne: true
        isSetofReturn: false
      } },
"search_document_chunks":
{ Args: { "p_document_ids"?: (string)[],"p_embedding"?: string,"p_limit"?: number,"p_query": string,"p_subject_id"?: string,"p_user_id": string }; Returns: {
              "chunk_id": number,"content": string,"document_id": string,"document_name": string,"heading": string,"page_end": number,"page_start": number,"score": number,"similarity": number
            }[]
                           },
"sessions_to_note":
{ Args: { "p_limit"?: number,"p_now"?: string,"p_user_id"?: string }; Returns: {
              "kind": Database["public"]['Enums']["session_kind"],"source_id": string,"user_id": string
            }[]
                           },
"usage_report":
{ Args: { "p_since": string }; Returns: {
              "audio_in_seconds": number,"audio_out_seconds": number,"est_cost_usd": number,"events": number,"input_tokens": number,"kind": string,"model": string,"output_tokens": number,"provider": string,"voice_seconds": number
            }[]
                           },
"usage_save_call":
{ Args: { "p_audio_in_seconds"?: number,"p_audio_out_seconds"?: number,"p_cost_usd": number,"p_provider": string,"p_seconds": number,"p_session_id": string,"p_user_id": string }; Returns: undefined
                           },
"usage_spent_since":
{ Args: { "p_since": string }; Returns: number
                           },
"voice_attach_conversation":
{ Args: { "p_conversation_id": string,"p_session_id": string,"p_user_id": string }; Returns: {
              "connected_seconds": number,
"created_at": string,
"credit_state": Database["public"]['Enums']["voice_credit_state"],
"disconnected_at": string | null,
"document_ids": (string)[],
"end_reason": string | null,
"ended_at": string | null,
"id": string,
"language": string,
"last_heartbeat_at": string | null,
"limit_seconds": number,
"mode": Database["public"]['Enums']["learning_mode"],
"provider": string,
"provider_calls": NonNullable<Json>,
"provider_conversation_id": string | null,
"provider_conversation_ids": (string)[],
"provider_seconds": number | null,
"reconnect_count": number,
"request_id": string,
"resume_handle": string | null,
"started_at": string | null,
"status": Database["public"]['Enums']["voice_status"],
"subject_id": string | null,
"topic": string | null,
"updated_at": string,
"usage": NonNullable<Json>,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "voice_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"voice_end_session":
{ Args: { "p_now"?: string,"p_provider_seconds"?: number,"p_reason": string,"p_session_id": string,"p_user_id": string }; Returns: {
              "connected_seconds": number,
"created_at": string,
"credit_state": Database["public"]['Enums']["voice_credit_state"],
"disconnected_at": string | null,
"document_ids": (string)[],
"end_reason": string | null,
"ended_at": string | null,
"id": string,
"language": string,
"last_heartbeat_at": string | null,
"limit_seconds": number,
"mode": Database["public"]['Enums']["learning_mode"],
"provider": string,
"provider_calls": NonNullable<Json>,
"provider_conversation_id": string | null,
"provider_conversation_ids": (string)[],
"provider_seconds": number | null,
"reconnect_count": number,
"request_id": string,
"resume_handle": string | null,
"started_at": string | null,
"status": Database["public"]['Enums']["voice_status"],
"subject_id": string | null,
"topic": string | null,
"updated_at": string,
"usage": NonNullable<Json>,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "voice_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"voice_heartbeat":
{ Args: { "p_connected": boolean,"p_conversation_id"?: string,"p_now"?: string,"p_session_id": string,"p_user_id": string }; Returns: {
              "connected_seconds": number,
"created_at": string,
"credit_state": Database["public"]['Enums']["voice_credit_state"],
"disconnected_at": string | null,
"document_ids": (string)[],
"end_reason": string | null,
"ended_at": string | null,
"id": string,
"language": string,
"last_heartbeat_at": string | null,
"limit_seconds": number,
"mode": Database["public"]['Enums']["learning_mode"],
"provider": string,
"provider_calls": NonNullable<Json>,
"provider_conversation_id": string | null,
"provider_conversation_ids": (string)[],
"provider_seconds": number | null,
"reconnect_count": number,
"request_id": string,
"resume_handle": string | null,
"started_at": string | null,
"status": Database["public"]['Enums']["voice_status"],
"subject_id": string | null,
"topic": string | null,
"updated_at": string,
"usage": NonNullable<Json>,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "voice_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"voice_prepare_reconnect":
{ Args: { "p_now"?: string,"p_provider_seconds"?: number,"p_session_id": string,"p_user_id": string }; Returns: {
              "connected_seconds": number,
"created_at": string,
"credit_state": Database["public"]['Enums']["voice_credit_state"],
"disconnected_at": string | null,
"document_ids": (string)[],
"end_reason": string | null,
"ended_at": string | null,
"id": string,
"language": string,
"last_heartbeat_at": string | null,
"limit_seconds": number,
"mode": Database["public"]['Enums']["learning_mode"],
"provider": string,
"provider_calls": NonNullable<Json>,
"provider_conversation_id": string | null,
"provider_conversation_ids": (string)[],
"provider_seconds": number | null,
"reconnect_count": number,
"request_id": string,
"resume_handle": string | null,
"started_at": string | null,
"status": Database["public"]['Enums']["voice_status"],
"subject_id": string | null,
"topic": string | null,
"updated_at": string,
"usage": NonNullable<Json>,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "voice_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"voice_record_provider_call":
{ Args: { "p_conversation_id": string,"p_cost_usd"?: number,"p_seconds": number }; Returns: {
              "connected_seconds": number,
"created_at": string,
"credit_state": Database["public"]['Enums']["voice_credit_state"],
"disconnected_at": string | null,
"document_ids": (string)[],
"end_reason": string | null,
"ended_at": string | null,
"id": string,
"language": string,
"last_heartbeat_at": string | null,
"limit_seconds": number,
"mode": Database["public"]['Enums']["learning_mode"],
"provider": string,
"provider_calls": NonNullable<Json>,
"provider_conversation_id": string | null,
"provider_conversation_ids": (string)[],
"provider_seconds": number | null,
"reconnect_count": number,
"request_id": string,
"resume_handle": string | null,
"started_at": string | null,
"status": Database["public"]['Enums']["voice_status"],
"subject_id": string | null,
"topic": string | null,
"updated_at": string,
"usage": NonNullable<Json>,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "voice_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"voice_report_connection":
{ Args: { "p_conversation_id": string,"p_resume_handle"?: string,"p_session_id": string,"p_usage"?: Json,"p_user_id": string }; Returns: undefined
                           },
"voice_reserve_session":
{ Args: { "p_document_ids"?: (string)[],"p_language"?: string,"p_limit_seconds"?: number,"p_mode"?: Database["public"]['Enums']["learning_mode"],"p_now"?: string,"p_provider": string,"p_request_id": string,"p_subject_id"?: string,"p_topic"?: string,"p_user_id": string }; Returns: {
              "connected_seconds": number,
"created_at": string,
"credit_state": Database["public"]['Enums']["voice_credit_state"],
"disconnected_at": string | null,
"document_ids": (string)[],
"end_reason": string | null,
"ended_at": string | null,
"id": string,
"language": string,
"last_heartbeat_at": string | null,
"limit_seconds": number,
"mode": Database["public"]['Enums']["learning_mode"],
"provider": string,
"provider_calls": NonNullable<Json>,
"provider_conversation_id": string | null,
"provider_conversation_ids": (string)[],
"provider_seconds": number | null,
"reconnect_count": number,
"request_id": string,
"resume_handle": string | null,
"started_at": string | null,
"status": Database["public"]['Enums']["voice_status"],
"subject_id": string | null,
"topic": string | null,
"updated_at": string,
"usage": NonNullable<Json>,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "voice_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"voice_rules":
{ Args: Record<PropertyKey, never>; Returns: {
              "connect_window": string,"grace_window": string,"max_age": string,"refund_below_seconds": number,"stale_after": string
            }[]
                           },
"voice_sessions_due":
{ Args: { "p_limit"?: number,"p_now"?: string,"p_user_id"?: string }; Returns: {
              "conversation_id": string,"reason": string,"session_id": string,"user_id": string
            }[]
                           }
          }
          Enums: {
            "credit_reason": "purchase"|"grant"|"reserve"|"consume"|"refund","document_status": "uploaded"|"processing"|"ready"|"failed","learning_mode": "socratic"|"explainer"|"quiz"|"teach_back"|"exam_drill","mastery_trend": "new"|"learning"|"practicing"|"mastered","note_type": "summary"|"mistake"|"takeaway"|"open_question","plan_status": "planned"|"done"|"skipped","session_kind": "chat"|"voice","voice_credit_state": "reserved"|"consumed"|"refunded","voice_status": "reserved"|"active"|"paused"|"ended"|"expired"|"failed"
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
            "credit_reason": ["purchase", "grant", "reserve", "consume", "refund"],"document_status": ["uploaded", "processing", "ready", "failed"],"learning_mode": ["socratic", "explainer", "quiz", "teach_back", "exam_drill"],"mastery_trend": ["new", "learning", "practicing", "mastered"],"note_type": ["summary", "mistake", "takeaway", "open_question"],"plan_status": ["planned", "done", "skipped"],"session_kind": ["chat", "voice"],"voice_credit_state": ["reserved", "consumed", "refunded"],"voice_status": ["reserved", "active", "paused", "ended", "expired", "failed"]
          }
        }
} as const
