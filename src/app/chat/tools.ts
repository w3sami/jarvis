export const tools = [
    {
      "type": "function",
      "function": {
        "name": "view",
        "description": "View contents of a file or directory",
        "parameters": {
          "type": "object",
          "properties": {
            "path": {
              "type": "string",
              "description": "Absolute path to the file or directory"
            },
            "viewRange": {
              "type": "array",
              "items": {
                "type": "number"
              },
              "minItems": 2,
              "maxItems": 2,
              "description": "Optional range of lines to view [start, end]. Use -1 for end to view until EOF"
            }
          },
          "required": ["path"]
        }
      }
    },
    {
      "type": "function",
      "function": {
        "name": "create",
        "description": "Create a new file with specified content",
        "parameters": {
          "type": "object",
          "properties": {
            "path": {
              "type": "string",
              "description": "Absolute path where the file should be created"
            },
            "fileText": {
              "type": "string",
              "description": "Content to write to the file"
            }
          },
          "required": ["path", "fileText"]
        }
      }
    },
    {
      "type": "function",
      "function": {
        "name": "str_replace",
        "description": "Replace a unique string in a file with new content",
        "parameters": {
          "type": "object",
          "properties": {
            "path": {
              "type": "string",
              "description": "Absolute path to the file"
            },
            "oldStr": {
              "type": "string",
              "description": "String to replace (must appear exactly once in file)"
            },
            "newStr": {
              "type": "string",
              "description": "New string to replace with"
            }
          },
          "required": ["path", "oldStr"]
        }
      }
    },
    {
      "type": "function",
      "function": {
        "name": "insert",
        "description": "Insert content at a specific line in a file",
        "parameters": {
          "type": "object",
          "properties": {
            "path": {
              "type": "string",
              "description": "Absolute path to the file"
            },
            "insertLine": {
              "type": "number",
              "description": "Line number where content should be inserted (0-based)"
            },
            "newStr": {
              "type": "string",
              "description": "Content to insert"
            }
          },
          "required": ["path", "insertLine", "newStr"]
        }
      }
    },
    {
      "type": "function",
      "function": {
        "name": "undo_edit",
        "description": "Undo the last edit made to a file",
        "parameters": {
          "type": "object",
          "properties": {
            "path": {
              "type": "string",
              "description": "Absolute path to the file"
            }
          },
          "required": ["path"]
        }
      }
    },
    {
      "type": "function",
      "function": {
        "name": "system_info",
        "description": "Get system information including architecture, platform, temp directory and hostname",
        "parameters": {
          "type": "object",
          "properties": {}
        }
      }
    },
    {
      "type": "function",
      "function": {
        "name": "exec",
        "description": "Execute a system command",
        "parameters": {
          "type": "object",
          "properties": {
            "command": {
              "type": "string",
              "description": "Command to execute"
            },
            "workingDir": {
              "type": "string",
              "description": "Optional working directory for command execution"
            }
          },
          "required": ["command"]
        }
      }
    },
    {
      "type": "function",
      "function": {
        "name": "curl",
        "description": "Download content from a URL",
        "parameters": {
          "type": "object",
          "properties": {
            "url": {
              "type": "string",
              "description": "URL to download from"
            }
          },
          "required": ["url"]
        }
      }
    },
    {
      "type": "function",
      "function": {
        "name": "grep",
        "description": "Search for a pattern recursively in files.",
        "parameters": {
          "type": "object",
          "properties": {
            "query": {
              "type": "string",
              "description": "Pattern to search for"
            },
            "filename": {
              "type": "string",
              "description": "File to search in Use --include for filtering file types. Do not use ** glob patterns."
            },
            "linesBefore": {
              "type": "number",
              "description": "Number of lines to show before each match"
            },
            "linesAfter": {
              "type": "number",
              "description": "Number of lines to show after each match"
            }
          },
          "required": ["query", "filename"]
        }
      }
    }
  ];
