import os
import google.generativeai as genai
from dotenv import load_dotenv

# 1. Try to load the secrets file
print("--- DIAGNOSTIC START ---")
load_success = load_dotenv()

if load_success:
    print("✅ .env file found and loaded.")
else:
    print("❌ .env file NOT found. Check if it is named '.env' or '.env.txt'")

# 2. Check the Key
api_key = os.getenv("GOOGLE_API_KEY")

if not api_key:
    print("❌ Error: GOOGLE_API_KEY is missing or empty.")
else:
    # Print the first 4 characters to verify (don't show the whole thing)
    masked_key = api_key[:4] + "..."
    print(f"✅ API Key detected: {masked_key}")

    # 3. Test the Connection
    print("📡 Attempting to contact Google Gemini...")
    try:
        genai.configure(api_key=api_key)
        model = genai.GenerativeModel('gemini-pro')
        response = model.generate_content("Hello, are you online?")
        print(f"✅ SUCCESS! Google replied: {response.text}")
    except Exception as e:
        print(f"❌ CONNECTION FAILED: {e}")

print("--- DIAGNOSTIC END ---")