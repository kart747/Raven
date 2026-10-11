import os

import uvicorn
from dotenv import load_dotenv

load_dotenv()

if __name__ == "__main__":
    uvicorn.run(
        "app.main:app",
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8000")),
        reload=os.getenv("RELOAD", "1") == "1",
        reload_dirs=["app"],            # not venv/: installing a package would restart the server
        # Browsers keep /live/stream open; without a limit a reload or Ctrl+C waits for them forever
        timeout_graceful_shutdown=5,
    )
