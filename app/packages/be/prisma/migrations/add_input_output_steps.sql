-- Add INPUT/OUTPUT handler types
-- This will be auto-generated when you run: npx prisma migrate dev

-- Update existing pipelines to have INPUT/OUTPUT steps
-- Run this after the migration

DO $$
DECLARE
    pipeline_record RECORD;
    input_step_id INT;
    output_step_id INT;
BEGIN
    -- For each existing pipeline without INPUT/OUTPUT steps
    FOR pipeline_record IN 
        SELECT p.id, p.name 
        FROM "Pipeline" p 
        WHERE NOT EXISTS (
            SELECT 1 FROM "Step" s 
            WHERE s."pipelineId" = p.id 
            AND s."handlerType" IN ('INPUT', 'OUTPUT')
        )
    LOOP
        -- Create INPUT step
        INSERT INTO "Step" (
            name, "pipelineId", "handlerType", "order",
            "inputSchema", "outputSchema", "handlerConfig"
        ) VALUES (
            'Pipeline Input',
            pipeline_record.id,
            'INPUT',
            0,
            NULL,
            '{"type": "object", "properties": {"inputData": {"type": "object"}, "files": {"type": "array"}, "metadata": {"type": "object"}}}',
            '{}'
        ) RETURNING id INTO input_step_id;

        -- Create OUTPUT step
        INSERT INTO "Step" (
            name, "pipelineId", "handlerType", "order",
            "inputSchema", "outputSchema", "handlerConfig"
        ) VALUES (
            'Pipeline Output',
            pipeline_record.id,
            'OUTPUT',
            999,
            '{"type": "object"}',
            NULL,
            '{"validateAgainstScenario": true}'
        ) RETURNING id INTO output_step_id;

        RAISE NOTICE 'Added INPUT/OUTPUT steps to pipeline: %', pipeline_record.name;
    END LOOP;
END $$;
