import re
import json
import sys

def parse_cbc_report(text):
    """
    Parses CBC report text and extracts lab values.
    Supports traditional column layout and horizontal layouts.
    """
    results = []
    
    # Define common CBC components and their common abbreviations
    components = {
        'WBC': ['WBC', 'White Blood Cell Count', 'Leukocytes'],
        'RBC': ['RBC', 'Red Blood Cell Count', 'Erythrocytes'],
        'Hemoglobin': ['Hemoglobin', 'HGB', 'Hb'],
        'Hematocrit': ['Hematocrit', 'HCT'],
        'MCV': ['MCV', 'Mean Corpuscular Volume'],
        'MCH': ['MCH', 'Mean Corpuscular Hemoglobin'],
        'MCHC': ['MCHC', 'Mean Corpuscular Hemoglobin Concentration'],
        'RDW': ['RDW', 'Red Cell Distribution Width'],
        'Platelets': ['Platelets', 'PLT', 'Platelet Count'],
        'MPV': ['MPV', 'Mean Platelet Volume'],
        'Neutrophils': ['Neutrophils', 'NEUT', 'NE'],
        'Lymphocytes': ['Lymphocytes', 'LYMPH', 'LY'],
        'Monocytes': ['Monocytes', 'MONO', 'MO'],
        'Eosinophils': ['Eosinophils', 'EOS'],
        'Basophils': ['Basophils', 'BASO', 'BA']
    }

    # Normalize text: remove extra spaces, keep line breaks
    lines = [line.strip() for line in text.split('\n') if line.strip()]
    
    for line in lines:
        # Try to find a component in the line
        found_comp = None
        found_key = None
        for key, aliases in components.items():
            for alias in aliases:
                # Use word boundaries to avoid partial matches (e.g., "MC" in "MCH")
                if re.search(rf'\b{re.escape(alias)}\b', line, re.IGNORECASE):
                    found_comp = alias
                    found_key = key
                    break
            if found_comp:
                break
        
        if found_comp:
            # Extract numeric value
            # Matches numbers like 7.2, 245, 13.0-17.0 (takes the first one)
            value_match = re.search(r'(\d+\.?\d*)', line.replace(found_comp, '', 1))
            if value_match:
                value = float(value_match.group(1))
                
                # Extract unit (optional)
                # Look for common units: x10^3/uL, x10^6/uL, g/dL, %, fL, pg
                unit_match = re.search(r'(x10\^?\d/?uL|g/dL|%|fL|pg)', line, re.IGNORECASE)
                unit = unit_match.group(0) if unit_match else None
                
                # Extract reference range (optional)
                # Look for patterns like (4.0 - 11.0) or 4.0-11.0
                range_match = re.search(r'\(?(\d+\.?\d*)\s*-\s*(\d+\.?\d*)\)?', line)
                ref_low = float(range_match.group(1)) if range_match else None
                ref_high = float(range_match.group(2)) if range_match else None
                
                results.append({
                    "testName": found_key,
                    "testAbbreviation": found_comp,
                    "value": value,
                    "unit": unit,
                    "referenceRangeLow": ref_low,
                    "referenceRangeHigh": ref_high
                })

    # Deduplicate by testName (keep first occurrence)
    unique_results = []
    seen = set()
    for res in results:
        if res["testName"] not in seen:
            unique_results.append(res)
            seen.add(res["testName"])
            
    return unique_results

if __name__ == "__main__":
    if len(sys.argv) > 1:
        input_text = sys.argv[1]
        try:
            parsed = parse_cbc_report(input_text)
            print(json.dumps(parsed))
        except Exception as e:
            print(json.dumps({"error": str(e)}))
    else:
        # Default templates for testing if no input provided
        cbc_templates = [
            """
            COMPLETE BLOOD COUNT (CBC)
            
            Test                  Result    Flags    Reference Range    Units
            -----------------------------------------------------------------
            WBC                   7.2                4.0 - 11.0         x10^3/uL
            RBC                   4.85               4.20 - 5.80        x10^6/uL
            Hemoglobin           14.2                13.0 - 17.0        g/dL
            Hematocrit           42.1                40.0 - 50.0        %
            MCV                  87.0                80.0 - 100.0       fL
            MCH                  29.3                27.0 - 33.0        pg
            MCHC                 33.7                32.0 - 36.0        g/dL
            RDW                  13.2                11.5 - 14.5        %
            Platelets           245                 150 - 450          x10^3/uL
            MPV                  10.2                7.0 - 12.0         fL
            Neutrophils          58                  40 - 80            %
            Lymphocytes         32                   20 - 40            %
            Monocytes           6                    2 - 10             %
            Eosinophils         3                    1 - 6              %
            Basophils           1                    0 - 2              %
            """,
            """
            HEMATOLOGY
            
            WBC: 6.8 x10^3/uL      (4.0-11.0)
            RBC: 4.92 x10^6/uL     (4.20-5.80)
            HGB: 13.8 g/dL         (13.0-17.0)  
            HCT: 41.2 %            (40.0-50.0)
            MCV: 83.7 fL           (80.0-100.0)
            PLT: 278 x10^3/uL      (150-450)
            """
        ]
        all_results = [parse_cbc_report(template) for template in cbc_templates]
        print(json.dumps(all_results, indent=2))
