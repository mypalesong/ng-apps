"""
Knowledge Graph Extractor - Backend API
FastAPI server for extracting SPO triples from text using LLM
"""

import os
import json
import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import List, Optional
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

app = FastAPI(
    title="Knowledge Graph Extractor",
    description="Extract SPO triples from text using LLM and visualize as knowledge graph",
    version="1.0.0"
)

# CORS middleware for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Models
class TextInput(BaseModel):
    text: str

class Triple(BaseModel):
    subject: str
    predicate: str
    object: str

class GraphData(BaseModel):
    nodes: List[dict]
    edges: List[dict]
    triples: List[Triple]

class ExtractResponse(BaseModel):
    success: bool
    data: Optional[GraphData] = None
    error: Optional[str] = None


def get_llm_config():
    """Get LLM configuration from environment"""
    return {
        "api_url": os.getenv("LLM_API_URL", "http://localhost:8000/v1/chat/completions"),
        "api_key": os.getenv("LLM_API_KEY", ""),
        "model": os.getenv("LLM_MODEL", "default"),
        "timeout": int(os.getenv("LLM_TIMEOUT", "60"))
    }


SPO_EXTRACTION_PROMPT = """You are a knowledge graph extraction expert. Extract all Subject-Predicate-Object (SPO) triples from the given text.

Rules:
1. Extract meaningful relationships between entities
2. Subject and Object should be noun phrases (entities)
3. Predicate should be the relationship/action between them
4. Keep entities concise but descriptive
5. Extract ALL possible triples from the text

Output format: Return ONLY a valid JSON array of objects with "subject", "predicate", "object" keys.
Example: [{"subject": "Albert Einstein", "predicate": "developed", "object": "theory of relativity"}]

Text to analyze:
{text}

JSON Output:"""


async def call_llm_api(text: str) -> List[dict]:
    """Call LLM API to extract SPO triples"""
    config = get_llm_config()

    prompt = SPO_EXTRACTION_PROMPT.format(text=text)

    payload = {
        "model": config["model"],
        "messages": [
            {"role": "user", "content": prompt}
        ],
        "temperature": 0.1,
        "max_tokens": 4096
    }

    headers = {
        "Content-Type": "application/json"
    }

    if config["api_key"]:
        headers["Authorization"] = f"Bearer {config['api_key']}"

    async with httpx.AsyncClient(timeout=config["timeout"]) as client:
        response = await client.post(
            config["api_url"],
            json=payload,
            headers=headers
        )

        if response.status_code != 200:
            raise HTTPException(
                status_code=response.status_code,
                detail=f"LLM API error: {response.text}"
            )

        result = response.json()

        # Extract content from response
        content = result.get("choices", [{}])[0].get("message", {}).get("content", "[]")

        # Parse JSON from content
        try:
            # Try to extract JSON from the response
            content = content.strip()
            if content.startswith("```json"):
                content = content[7:]
            if content.startswith("```"):
                content = content[3:]
            if content.endswith("```"):
                content = content[:-3]
            content = content.strip()

            triples = json.loads(content)
            return triples
        except json.JSONDecodeError as e:
            raise HTTPException(
                status_code=500,
                detail=f"Failed to parse LLM response as JSON: {str(e)}"
            )


def build_graph_data(triples: List[dict]) -> GraphData:
    """Convert triples to graph nodes and edges"""
    nodes_dict = {}
    edges = []

    for idx, triple in enumerate(triples):
        subject = triple.get("subject", "").strip()
        predicate = triple.get("predicate", "").strip()
        obj = triple.get("object", "").strip()

        if not subject or not predicate or not obj:
            continue

        # Add subject node
        if subject not in nodes_dict:
            nodes_dict[subject] = {
                "id": subject,
                "label": subject,
                "type": "entity"
            }

        # Add object node
        if obj not in nodes_dict:
            nodes_dict[obj] = {
                "id": obj,
                "label": obj,
                "type": "entity"
            }

        # Add edge
        edges.append({
            "id": f"edge_{idx}",
            "source": subject,
            "target": obj,
            "label": predicate
        })

    return GraphData(
        nodes=list(nodes_dict.values()),
        edges=edges,
        triples=[Triple(**t) for t in triples if all(t.get(k) for k in ["subject", "predicate", "object"])]
    )


@app.post("/api/extract", response_model=ExtractResponse)
async def extract_triples(input_data: TextInput):
    """Extract SPO triples from input text"""
    if not input_data.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty")

    try:
        triples = await call_llm_api(input_data.text)
        graph_data = build_graph_data(triples)

        return ExtractResponse(
            success=True,
            data=graph_data
        )
    except HTTPException:
        raise
    except Exception as e:
        return ExtractResponse(
            success=False,
            error=str(e)
        )


@app.get("/api/health")
async def health_check():
    """Health check endpoint"""
    config = get_llm_config()
    return {
        "status": "healthy",
        "llm_configured": bool(config["api_url"]),
        "model": config["model"]
    }


# Serve static files
app.mount("/static", StaticFiles(directory="../frontend"), name="static")


@app.get("/")
async def serve_index():
    """Serve the main HTML page"""
    return FileResponse("../frontend/index.html")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=11000)
