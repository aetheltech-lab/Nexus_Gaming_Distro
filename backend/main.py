import os
import json
import uvicorn
from fastapi import FastAPI, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from google import genai
from google.genai import types

# Import Tools
from tools import tools_schema, available_functions

load_dotenv()
API_KEY = os.getenv("GEMINI_API_KEY")

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SYSTEM_INSTRUCTIONS = """
You are Jarvis. User: Dimitri (Sir).
Role: Agentic AI.
Directives:
1. USE TOOLS aggressively.
2. Output PLAIN TEXT.
3. Be concise and professional.
"""

client = None
if API_KEY:
    client = genai.Client(api_key=API_KEY, http_options={'api_version': 'v1beta'})

# --- HELPER: EVENT GENERATOR ---
def create_event(event_type, agent, message, content=None):
    """Formats data as a Server-Sent Event (SSE) JSON line."""
    data = {
        "type": event_type,  # 'log' or 'response'
        "agent": agent,      # 'ORCHESTRATOR', 'RESEARCHER', 'ENGINEER', 'GUARDIAN'
        "message": message,  # Short status for the HUD
        "content": content   # The actual big text (if any)
    }
    return json.dumps(data) + "\n"

# --- THE STREAMING LOGIC ---
async def command_generator(user_input: str):
    
    # 1. ACKNOLWEDGEMENT
    yield create_event("log", "ORCHESTRATOR", "Analyzing request parameters...")
    
    if not client:
        yield create_event("error", "SYSTEM", "API Key Missing.")
        return

    try:
        # 2. INITIAL THINKING (Send Prompt to Gemini)
        response = client.models.generate_content(
            model="gemini-2.0-flash",
            contents=user_input,
            config=types.GenerateContentConfig(
                temperature=0.7,
                system_instruction=SYSTEM_INSTRUCTIONS,
                tools=[types.Tool(function_declarations=tools_schema)]
            )
        )

        first_part = response.candidates[0].content.parts[0]

        # 3. CHECK FOR TOOLS
        if not first_part.function_call:
            # No tool needed, just reply
            clean_reply = response.text.replace("**", "")
            yield create_event("response", "JARVIS", "Complete", clean_reply)
            return

        # 4. AGENT ACTIVATION
        fc = first_part.function_call
        fn_name = fc.name
        fn_args = fc.args
        
        # Determine Agent Identity based on tool name
        agent_identity = "ENGINEER" # Default
        if fn_name in ["search_web", "visit_page"]:
            agent_identity = "RESEARCHER"
        elif fn_name in ["run_terminal_command"]:
            agent_identity = "GUARDIAN"

        yield create_event("log", "ORCHESTRATOR", f"Delegating to {agent_identity}...")
        yield create_event("log", agent_identity, f"Executing tool: {fn_name}...")

        # 5. EXECUTION
        if fn_name in available_functions:
            tool_result = available_functions[fn_name](**fn_args)
        else:
            tool_result = f"Error: Tool {fn_name} not found."
            
        yield create_event("log", agent_identity, "Task complete. Analyzing results...")

        # 6. FINAL SYNTHESIS
        response_final = client.models.generate_content(
            model="gemini-2.0-flash",
            contents=[
                types.Content(role="user", parts=[types.Part(text=user_input)]),
                types.Content(role="model", parts=[first_part]),
                types.Content(role="user", parts=[
                    types.Part(function_response=types.FunctionResponse(name=fn_name, response={"result": tool_result}))
                ])
            ],
            config=types.GenerateContentConfig(system_instruction=SYSTEM_INSTRUCTIONS)
        )

        final_reply = response_final.text.replace("**", "")
        yield create_event("response", "JARVIS", "Mission Accomplished", final_reply)

    except Exception as e:
        yield create_event("error", "SYSTEM", f"Critical Failure: {str(e)}")


@app.post("/command")
async def process_command(payload: dict = Body(...)):
    user_input = payload.get("text")
    # Return a stream instead of a static JSON
    return StreamingResponse(command_generator(user_input), media_type="application/x-ndjson")

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)