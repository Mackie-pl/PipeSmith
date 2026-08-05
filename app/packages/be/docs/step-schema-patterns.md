# Step Schema Patterns

This document defines standard JSON Schema patterns for Step `inputSchema` and `outputSchema` fields.

## Basic Data Types

### Plain Text
```json
{
  "type": "string",
  "description": "Plain text input/output"
}
```

### Single Image
```json
{
  "type": "object",
  "properties": {
    "assetId": {
      "type": "integer",
      "description": "Reference to Asset record"
    },
    "mimeType": {
      "type": "string",
      "pattern": "^image/",
      "description": "Image MIME type"
    }
  },
  "required": ["assetId"]
}
```

### Audio File
```json
{
  "type": "object",
  "properties": {
    "assetId": {"type": "integer"},
    "mimeType": {
      "type": "string", 
      "pattern": "^audio/"
    },
    "duration": {"type": "number", "description": "Duration in seconds"}
  },
  "required": ["assetId"]
}
```

### Video File
```json
{
  "type": "object",
  "properties": {
    "assetId": {"type": "integer"},
    "mimeType": {
      "type": "string",
      "pattern": "^video/"
    },
    "duration": {"type": "number"},
    "resolution": {
      "type": "object",
      "properties": {
        "width": {"type": "integer"},
        "height": {"type": "integer"}
      }
    }
  },
  "required": ["assetId"]
}
```

## Structured Data

### Simple JSON Object
```json
{
  "type": "object",
  "properties": {
    "answer": {"type": "string"},
    "confidence": {
      "type": "number",
      "minimum": 0,
      "maximum": 1
    }
  },
  "required": ["answer"]
}
```

### Classification Result
```json
{
  "type": "object",
  "properties": {
    "category": {"type": "string"},
    "confidence": {"type": "number", "minimum": 0, "maximum": 1},
    "categories": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "name": {"type": "string"},
          "score": {"type": "number"}
        }
      }
    }
  },
  "required": ["category", "confidence"]
}
```

### Entity Extraction
```json
{
  "type": "object",
  "properties": {
    "entities": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "text": {"type": "string"},
          "label": {"type": "string"},
          "start": {"type": "integer"},
          "end": {"type": "integer"},
          "confidence": {"type": "number"}
        },
        "required": ["text", "label"]
      }
    },
    "text": {"type": "string", "description": "Original text"}
  }
}
```

## Multi-Modal Patterns

### Text + Images
```json
{
  "type": "object",
  "properties": {
    "text": {"type": "string"},
    "images": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "assetId": {"type": "integer"},
          "caption": {"type": "string"},
          "mimeType": {"type": "string", "pattern": "^image/"}
        },
        "required": ["assetId"]
      }
    }
  }
}
```

### Document Analysis
```json
{
  "type": "object",
  "properties": {
    "document": {
      "type": "object",
      "properties": {
        "assetId": {"type": "integer"},
        "mimeType": {"type": "string"},
        "pageCount": {"type": "integer"}
      }
    },
    "query": {"type": "string"},
    "context": {"type": "string"}
  },
  "required": ["document"]
}
```

## File Collections

### Multiple Files
```json
{
  "type": "object",
  "properties": {
    "files": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "assetId": {"type": "integer"},
          "filename": {"type": "string"},
          "mimeType": {"type": "string"},
          "role": {
            "type": "string",
            "enum": ["primary", "reference", "context"]
          }
        },
        "required": ["assetId"]
      }
    },
    "metadata": {"type": "object"}
  }
}
```

## Error Handling

### Error Response
```json
{
  "type": "object",
  "properties": {
    "success": {"type": "boolean", "const": false},
    "error": {
      "type": "object",
      "properties": {
        "code": {"type": "string"},
        "message": {"type": "string"},
        "details": {"type": "object"}
      },
      "required": ["code", "message"]
    }
  },
  "required": ["success", "error"]
}
```

### Success Response Wrapper
```json
{
  "type": "object",
  "properties": {
    "success": {"type": "boolean", "const": true},
    "data": {
      "type": "object",
      "description": "Actual result data"
    },
    "metadata": {
      "type": "object",
      "properties": {
        "processingTime": {"type": "number"},
        "model": {"type": "string"},
        "tokens": {"type": "integer"}
      }
    }
  },
  "required": ["success", "data"]
}
```

## Common Definitions

Use these reusable definitions in your schemas:

```json
{
  "definitions": {
    "AssetReference": {
      "type": "object",
      "properties": {
        "assetId": {"type": "integer"},
        "filename": {"type": "string"},
        "mimeType": {"type": "string"}
      },
      "required": ["assetId"]
    },
    "Confidence": {
      "type": "number",
      "minimum": 0,
      "maximum": 1,
      "description": "Confidence score between 0 and 1"
    },
    "BoundingBox": {
      "type": "object",
      "properties": {
        "x": {"type": "number"},
        "y": {"type": "number"},
        "width": {"type": "number"},
        "height": {"type": "number"}
      },
      "required": ["x", "y", "width", "height"]
    }
  }
}
```

## Handler-Specific Patterns

### LLM Steps
- **Input**: Text or structured prompts, plus any image/PDF assets on the Example (sent as multimodal content parts)
- **Output**: Text, JSON, or structured responses
- **Common**: Include `temperature`, `maxTokens` in metadata; `attachFiles` / `imageDetail` control multimodal input

### VISION Steps
- **Reserved for traditional ML vision models** (classifiers, detectors, dedicated OCR) - not implemented yet
- For image/PDF understanding with a multimodal LLM, use an LLM step instead
- **Input**: Image assets
- **Output**: Labels, object detection, OCR results
- **Common**: Include bounding boxes for detected objects

### SCRIPT Steps
- **Input**: Flexible - depends on script requirements
- **Output**: Flexible - script-defined structure
- **Common**: Include execution logs in metadata

### API Steps
- **Input**: Request parameters and body
- **Output**: API response structure
- **Common**: Include HTTP status and headers in metadata

## Validation Rules

1. **Asset References**: Always use `assetId` to reference files
2. **MIME Types**: Use standard MIME type patterns for validation
3. **Required Fields**: Mark essential fields as required
4. **Confidence Scores**: Use 0-1 range for all confidence values
5. **Error Handling**: Include success/error wrapper for robust steps
6. **Metadata**: Use consistent metadata structure across steps

## Schema Evolution

When updating schemas:
1. Add new optional fields (don't break existing data)
2. Use `oneOf` for backward compatibility
3. Version schemas in `handlerConfig` if needed
4. Test schema changes against existing RunStep data
