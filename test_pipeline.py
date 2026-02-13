import subprocess
import json
import os

def test_nlp_pipeline():
    print("Testing NLP Pipeline...")
    template = """
    COMPLETE BLOOD COUNT (CBC)
    WBC                   7.2                4.0 - 11.0         x10^3/uL
    RBC                   4.85               4.20 - 5.80        x10^6/uL
    Hemoglobin           14.2                13.0 - 17.0        g/dL
    """
    
    script_path = "server/nlp_pipeline.py"
    process = subprocess.Popen(['python3', script_path, template], 
                               stdout=subprocess.PIPE, 
                               stderr=subprocess.PIPE,
                               text=True)
    stdout, stderr = process.communicate()
    
    if stderr:
        print(f"Error: {stderr}")
        return False
        
    try:
        results = json.loads(stdout)
        print(f"Extracted {len(results)} values.")
        for res in results:
            print(f"  - {res['testName']}: {res['value']} {res['unit']}")
        return len(results) == 3
    except Exception as e:
        print(f"Failed to parse output: {e}")
        return False

if __name__ == "__main__":
    success = test_nlp_pipeline()
    if success:
        print("\nPipeline logic verification: PASSED")
    else:
        print("\nPipeline logic verification: FAILED")
