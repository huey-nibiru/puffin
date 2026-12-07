-- Add language detection and translation fields to tickets and emails
ALTER TABLE tickets ADD COLUMN detected_language VARCHAR(10);
ALTER TABLE tickets ADD COLUMN labels TEXT[] DEFAULT '{}';

ALTER TABLE emails ADD COLUMN detected_language VARCHAR(10);

ALTER TABLE replies ADD COLUMN translated_body_text TEXT;
ALTER TABLE replies ADD COLUMN target_language VARCHAR(10);

-- Add index for label filtering
CREATE INDEX tickets_labels_idx ON tickets USING GIN(labels);
