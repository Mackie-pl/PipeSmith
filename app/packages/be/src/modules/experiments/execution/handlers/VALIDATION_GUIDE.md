# Output Validation System Guide

## Overview

The `OutputHandler` now implements a scalable, type-aware validation system that provides clear, actionable error messages to help users understand validation failures.

## Architecture

### 1. Type-Dispatched Validation

The system uses a **dispatcher pattern** that routes to specialized validators based on data type:

```
compareWithExpected() 
  ├─> validateString()     (strings & JSON strings)
  ├─> validateObject()     (objects - recursive)
  ├─> validateArray()      (arrays - recursive)
  ├─> validateNumber()     (numbers)
  └─> validateBoolean()    (booleans)
```

### 2. Field Path Tracking

Every validation error includes a **field path** (e.g., `output.user.name[0]`) to pinpoint exactly where the issue occurred, especially useful in nested structures.

## String Validation (Most Comprehensive)

String validation follows a **priority-based approach** with early returns for efficiency:

### Priority Levels

1. **Exact Match** → Returns immediately if strings are identical
2. **Empty Check** → Critical error if actual is empty but expected isn't
3. **Whitespace Issues** → Warning if difference is only leading/trailing spaces
4. **Case Sensitivity** → Warning if strings match when lowercased
5. **Newline Characters** → Warning if difference is only line ending styles
6. **JSON Parsing** → Attempts to parse as JSON and recursively validates
7. **Character Diff** → Generates detailed character-level diff using patience algorithm

### Why This Order?

- **Fast path for success**: Early return on exact match
- **Critical failures first**: Empty outputs are clear bugs
- **Common issues as warnings**: Whitespace/case often aren't real failures
- **Smart detection**: Automatically handles JSON strings
- **Detailed fallback**: Character diff for complex mismatches

## Error Messages

### Clear, Contextual Messages

Each error includes:
- **Error Code**: Programmatic error type (e.g., `TYPE_MISMATCH`)
- **Human Message**: Readable explanation
- **Field Path**: Exact location of the issue
- **Severity**: `ERROR`, `WARNING`, or `INFO`
- **Expected vs Actual**: What was expected and what was received
- **Suggestions**: Hints for fixing (e.g., "Consider trimming whitespace")

### Example Error Output

```json
{
  "id": "err_1234567890_abc123",
  "code": "WHITESPACE_MISMATCH",
  "message": "Whitespace mismatch detected",
  "severity": "warning",
  "fieldPath": "output.result",
  "metadata": {
    "expected": "Hello World",
    "actual": "  Hello World  ",
    "context": {
      "suggestion": "Consider trimming whitespace before comparison"
    }
  },
  "timestamp": "2025-09-30T18:46:00.000Z"
}
```

## Nested Structure Validation

### Objects

- Checks for **missing required fields**
- **Recursively validates** each field
- Field paths build up: `output.user.address.city`

### Arrays

- Validates **length mismatch** (warning, not error)
- **Recursively validates** each element
- Array paths include indices: `output.items[0].name`

### JSON Strings

- **Automatically detected** and parsed
- Recursively validated as structured data
- Errors reference both string path and parsed structure

## Extensibility

### Adding New Validators

To add validation for a new type:

1. Create a new private method: `validateYourType()`
2. Add a branch in `compareWithExpected()`
3. Return `ValidateError[]` array
4. Use `fieldPath` for nested error tracking

Example:
```typescript
private validateDate(
  actual: Date,
  expected: Date,
  fieldPath: string,
): ValidateError[] {
  const errors: ValidateError[] = [];
  
  if (actual.getTime() !== expected.getTime()) {
    errors.push(
      ValidationErrorFactory.createContentMismatchError(
        expected.toISOString(),
        actual.toISOString(),
        undefined,
        fieldPath,
      ),
    );
  }
  
  return errors;
}
```

### Adding New Error Types

1. Add error code to `ValidationErrorCode` enum in `error.types.ts`
2. Create factory method in `ValidationErrorFactory`
3. Use in validators

## Usage Example

```typescript
const result = this.compareWithExpected(
  { status: "success", data: "Hello" },
  { status: "success", data: "hello" },
  "output"
);

// result.valid = false
// result.errors = [
//   {
//     code: "CASE_MISMATCH",
//     message: "Case mismatch detected",
//     severity: "warning",
//     fieldPath: "output.data",
//     metadata: {
//       expected: "hello",
//       actual: "Hello"
//     }
//   }
// ]
```

## Best Practices

### For Users

1. **Check field path** first to locate the issue
2. **Read the suggestion** in error metadata
3. **Warnings vs Errors**: Warnings often indicate formatting issues, not logic bugs
4. **JSON strings**: The system automatically handles these

### For Developers

1. **Always include fieldPath** when calling validators
2. **Use appropriate severity**: Not everything is an ERROR
3. **Return early** on critical issues (type mismatch, empty values)
4. **Provide context** in error metadata to help debugging
5. **Test edge cases**: empty strings, null, undefined, deeply nested structures

## Performance Considerations

- **Early returns** prevent unnecessary checks
- **Lazy evaluation**: Diff only generated if needed
- **No redundant parsing**: JSON parsed once
- **Recursive depth**: Natural limit from data structure depth

## Future Enhancements

### Potential Additions

1. **Fuzzy string matching** with similarity scores
2. **Date/time validation** with tolerance
3. **Numeric tolerance** for floating-point comparisons
4. **Custom validators** via configuration
5. **Schema-based validation** (JSON Schema, Zod, etc.)
6. **Async validators** for external validation services
7. **Batch validation** for performance optimization

### Adding Schema Validation

When integrating with schema validators:

```typescript
// In validateObject() or compareWithExpected()
if (config.useSchemaValidation && input.step.outputSchema) {
  const schemaErrors = await this.validateAgainstSchema(
    actual,
    input.step.outputSchema,
    fieldPath
  );
  errors.push(...schemaErrors);
}
```
